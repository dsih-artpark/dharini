import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:es_client/es_client.dart';
import 'package:es_platform_mobile/models/pending_submission.dart';
import 'package:es_platform_mobile/services/database_service.dart';
import 'package:es_platform_mobile/services/sync_service.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory dir;

  setUpAll(() async {
    dir = Directory.systemTemp.createTempSync('sync_service');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
      const MethodChannel('plugins.flutter.io/path_provider'),
      (_) async => dir.path,
    );
    await DatabaseService.initialize();
  });

  tearDownAll(() async {
    await Hive.deleteFromDisk();
    dir.deleteSync(recursive: true);
  });

  // Queued the way the review screen queues it.
  Future<Map<dynamic, dynamic>> submittedVisitData(
      Map<String, dynamic> answers) async {
    await DatabaseService.savePendingSubmission(PendingVisitSubmission(
      id: 'visit-1',
      data: {
        'visitData': {
          'id': 'visit-1',
          'originalVisitId': 'visit-1',
          'siteId': 'site-1',
          'projectId': 'PNIAW2',
          'teamId': 'team-1',
          'visitedBy': ['u1'],
          'photos': <String>[],
          ...answers,
        },
        'samples': <Map<String, dynamic>>[],
      },
      photoFiles: const [],
      createdAt: DateTime.now(),
    ));
    final server = _FakeServer();
    final api = EsClient(basePathOverride: 'https://example.test/api');
    api.dio.httpClientAdapter = server;

    final result = await SyncService(api, null, projectId: 'PNIAW2').sync();

    expect(result.success, isTrue, reason: result.error);
    return (server.submitted.single.data as Map)['visitData'] as Map;
  }

  test('a submitted visit carries its disease and environmental answers',
      () async {
    final sent = await submittedVisitData({
      'diseaseQuestionnaireData': {
        'AI': {'farmType': 'Layer'},
      },
      'environmentalQuestionnaireData': {
        'Feed': {'typeOfFeed': 'Silage', 'feedSharedBetweenFarms': false},
      },
    });

    expect(sent['diseaseQuestionnaireData'], {
      'AI': {'farmType': 'Layer'},
    });
    expect(sent['environmentalQuestionnaireData'], {
      'Feed': {'typeOfFeed': 'Silage', 'feedSharedBetweenFarms': false},
    });
  });

  test('a visit queued by an older build, without the answers, still submits',
      () async {
    final sent = await submittedVisitData(const {});

    expect(sent.containsKey('environmentalQuestionnaireData'), isFalse);
  });
}

class _FakeServer implements HttpClientAdapter {
  final submitted = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.path.endsWith('/submit-visit')) submitted.add(options);
    return ResponseBody.fromString(
      jsonEncode({'success': true, 'message': 'ok'}),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}
