import 'dart:io';

import 'package:built_collection/built_collection.dart';
import 'package:built_value/json_object.dart';
import 'package:es_client/es_client.dart';
import 'package:es_platform_mobile/hooks/api.dart';
import 'package:es_platform_mobile/models/visit_draft.dart';
import 'package:es_platform_mobile/providers/connectivity_provider.dart';
import 'package:es_platform_mobile/services/visit_draft_repository.dart';
import 'package:es_platform_mobile/views/samplecollection/environmental_barcode_entry_screen.dart';
import 'package:es_platform_mobile/views/samplecollection/environmental_metadata_screen.dart';
import 'package:es_platform_mobile/views/samplecollection/models/sample_data.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fquery/fquery.dart';
import 'package:go_router/go_router.dart';
import 'package:hive/hive.dart';

const _feedAnswers = {
  'Feed': {'typeOfFeed': 'Silage'},
};
const _soilAnswers = {
  'Soil': {'soilMoisture': 'Dry'},
};

final _feed = SampleTypeCount(type: 'Feed', count: 1, sampleId: 'st-feed');
final _soil = SampleTypeCount(type: 'Soil', count: 1, sampleId: 'st-soil');

/// The visit as the Environmental Data screen hands it over: Feed answered.
final _visitWithFeed = UpdateVisitDto((b) => b
  ..visitStatus = VisitStatus.upcoming
  ..isCompleted = false
  ..environmentalQuestionnaireData = JsonObject(_feedAnswers));

void main() {
  late Directory dir;

  setUp(() {
    dir = Directory.systemTemp.createTempSync('env_barcode');
    Hive.init(dir.path);
    // No saved login, and no network.
    for (final entry in {
      'plugins.it_nomads.com/flutter_secure_storage': null,
      'dev.fluttercommunity.plus/connectivity': 'none',
      'dev.fluttercommunity.plus/connectivity_status': null,
    }.entries) {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(
              MethodChannel(entry.key), (_) async => entry.value);
    }
  });

  // Closing Hive here would wait forever on writes made under the test's clock.
  tearDown(() => dir.deleteSync(recursive: true));

  // Opens the screen, runs [act], saves, and returns the visit it hands on.
  Future<UpdateVisitDto> saveAndContinue(
    WidgetTester tester, {
    Future<void> Function()? act,
  }) async {
    UpdateVisitDto? handedOn;
    final router = GoRouter(routes: [
      GoRoute(
        path: '/',
        builder: (_, __) => EnvironmentalBarcodeEntryScreen(
          visitId: 'visit-1',
          updateVisitDto: _visitWithFeed,
          visitDetails: _visitDetails,
          selectedSamples: [_feed],
        ),
      ),
      GoRoute(
        path: '/SampleSelectionScreen',
        builder: (context, _) => TextButton(
          onPressed: () => context.pop([_soil]),
          child: const Text('pick soil'),
        ),
      ),
      GoRoute(
        path: '/EnvironmentalMetadataScreen',
        builder: (context, state) => TextButton(
          onPressed: () => context.pop(EnvironmentalMetadataResult(
            samples: [_soil],
            metadata: {
              ...(state.extra as Map)['existingMetadata']
                  as Map<String, Map<String, dynamic>>,
              ..._soilAnswers,
            },
          )),
          child: const Text('answer soil'),
        ),
      ),
      GoRoute(
        path: '/NextActionScreen',
        builder: (_, state) {
          handedOn = (state.extra as Map)['updateVisitDto'] as UpdateVisitDto;
          return const Text('next action');
        },
      ),
    ]);

    await tester.pumpWidget(QueryClientProvider(
      queryClient: QueryClient(),
      child: EsClientProvider(
        baseUrl: 'https://example.test/api',
        child: ConnectivityProvider(
          child: MaterialApp.router(key: UniqueKey(), routerConfig: router),
        ),
      ),
    ));
    await _settle(tester);
    await act?.call();
    await tester.tap(find.text('Save & Continue'));
    await _settle(tester);
    expect(find.text('next action'), findsOneWidget);
    return handedOn!;
  }

  testWidgets('answers given through Add More Samples stay with the visit',
      (tester) async {
    tester.view.physicalSize = const Size(1200, 4000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.runAsync(() => VisitDraftRepository.saveDraft(VisitDraft(
          visitId: 'visit-1',
          updatedAt: DateTime.now(),
          stepIndex: 4,
          stepData: {
            'environmentalMetadata': _feedAnswers,
            'sampleGroups_Environmental': [_group(_feed, 'FEED-1')],
          },
        )));

    final visit = await saveAndContinue(tester, act: () async {
      await tester.tap(find.text('Add More Samples'));
      await _settle(tester);
      await tester.tap(find.text('pick soil'));
      await _settle(tester);
      await tester.tap(find.text('answer soil'));
      await _settle(tester);
      await tester.enterText(
          find.widgetWithText(TextField, 'Enter prefix  e.g. BMM001').last,
          'SOIL');
      await tester.tap(find.text('Generate').last);
      await _settle(tester);
    });

    expect(visit.environmentalQuestionnaireData!.value,
        {..._feedAnswers, ..._soilAnswers});

    // Back to the Environmental Data screen and on again: it hands over only
    // its own answers, and the added samples come back from the draft.
    final again = await saveAndContinue(tester);

    expect(again.environmentalQuestionnaireData!.value,
        {..._feedAnswers, ..._soilAnswers});

    // Let the query cache's clean-up timers run out.
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(minutes: 10));
  });
}

// The draft is read and written with real file IO, which a fake-async pump
// never completes.
Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 8; i++) {
    await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 20)));
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Map<String, dynamic> _group(SampleTypeCount type, String barcode) => {
      'typeCount': type.toJson(),
      'mode': 'bulkGenerate',
      'bulkPrefix': '',
      'samples': [
        {'barcode': barcode},
      ],
    };

final _visitDetails = VisitResponseData((b) => b
  ..id = 'visit-1'
  ..site.id = 'site-1'
  ..site.name = 'Hebbal Farm'
  ..site.createdAt = DateTime.utc(2026)
  ..collector.replace(User((u) => u..id = 'u1'))
  ..visitScheduledAt = DateTime.utc(2026)
  ..visitStatus = VisitStatus.upcoming
  ..isCompleted = false
  ..createdAt = DateTime.utc(2026)
  ..updatedAt = DateTime.utc(2026)
  ..samples = ListBuilder<VisitSampleData>());
