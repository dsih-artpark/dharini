import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:es_platform_mobile/hooks/api.dart';
import 'package:es_platform_mobile/hooks/auth.dart';
import 'package:es_platform_mobile/services/database_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_hooks/flutter_hooks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fquery/fquery.dart';
import 'package:hive/hive.dart';

/// Serves the profile and three collectors, or fails like a phone with no
/// internet.
class _FakeServer implements HttpClientAdapter {
  bool online = true;

  @override
  Future<ResponseBody> fetch(RequestOptions options,
      Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    if (!online) {
      throw DioException.connectionError(
          requestOptions: options, reason: 'offline');
    }
    final data = options.path.contains('profile')
        ? {
            'id': 'u1',
            'firstName': 'Asha',
            'lastName': 'Rao',
            'email': 'asha@example.test',
            'roles': <Object>[],
            'contactNumber': '1',
            'createdAt': '2026-01-01T00:00:00Z',
            'updatedAt': '2026-01-01T00:00:00Z',
            'status': 'active',
          }
        : [
            {'id': 'u1', 'firstName': 'Asha', 'lastName': 'Rao'},
            {'id': 'u2', 'firstName': 'Ravi', 'lastName': 'K'},
            {'id': 'u3', 'firstName': 'Meena', 'lastName': 'S'},
          ];
    return ResponseBody.fromString(
      jsonEncode({'success': true, 'message': 'ok', 'data': data}),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late _FakeServer server;
  List<String?>? shown;

  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
            const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
            (_) async => null);
    server = _FakeServer();
    shown = null;
  });

  tearDown(Hive.close);

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 10; i++) {
      await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  // In memory: disk writes never finish under the test's fake clock.
  Future<void> openBoxes(WidgetTester tester) => tester.runAsync(() async {
        await Hive.openBox('collectors', bytes: Uint8List(0));
        await Hive.openBox('apiCache', bytes: Uint8List(0));
      });

  // One QueryClient is one run of the app: a new one is an app restart. The
  // profile loads before the collectors, as it does on the way to Create Site.
  Future<void> openApp(WidgetTester tester, QueryClient session,
      {bool collectors = true}) async {
    Widget app({required bool collectors}) => QueryClientProvider(
          queryClient: session,
          child: EsClientProvider(
            baseUrl: 'https://example.test',
            child: Builder(builder: (context) {
              EsClientProvider.of(context).esClient.dio.httpClientAdapter =
                  server;
              return HookBuilder(
                key: ValueKey(collectors),
                builder: (_) {
                  useProfile();
                  if (collectors) {
                    shown = useCollectors('P1')
                        .data
                        ?.map((u) => u.firstName)
                        .toList();
                  }
                  return const SizedBox();
                },
              );
            }),
          ),
        );

    shown = null;
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(app(collectors: false));
    await settle(tester);
    if (!collectors) return;
    await tester.pumpWidget(app(collectors: true));
    await settle(tester);
  }

  // Lets the query library's clean-up timers run out.
  Future<void> closeApp(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(days: 31));
  }

  testWidgets('offline after a restart, lists every saved collector',
      (tester) async {
    await openBoxes(tester);
    await openApp(tester, QueryClient());
    expect(shown, ['Asha', 'Ravi', 'Meena']);

    server.online = false;
    await openApp(tester, QueryClient());
    expect(shown, ['Asha', 'Ravi', 'Meena']);
    await closeApp(tester);
  });

  testWidgets(
      'with nothing saved, offers the logged-in user until back online',
      (tester) async {
    await openBoxes(tester);
    await openApp(tester, QueryClient(), collectors: false);

    server.online = false;
    final session = QueryClient();
    await openApp(tester, session);
    expect(shown, ['Asha']);
    expect(DatabaseService.areCollectorsCached('P1'), isFalse);

    // What SyncServiceProvider does when the network returns.
    server.online = true;
    session.invalidateQueries(QueryKeys.collectors('P1'));
    await settle(tester);
    expect(shown, ['Asha', 'Ravi', 'Meena']);
    expect(DatabaseService.areCollectorsCached('P1'), isTrue);
    await closeApp(tester);
  });
}
