import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'package:student_attendance_mobile/main.dart';
import 'package:student_attendance_mobile/screens/s1_login_screen.dart';
import 'package:student_attendance_mobile/screens/s2_register_screen.dart';
import 'package:student_attendance_mobile/screens/s4_my_classes_screen.dart';
import 'package:student_attendance_mobile/screens/s8_result_screen.dart';
import 'package:student_attendance_mobile/models/student_models.dart';
import 'package:student_attendance_mobile/services/api_service.dart';
import 'package:student_attendance_mobile/services/offline_queue_service.dart';
import 'package:student_attendance_mobile/widgets/error_result.dart';

class _FailingStudentApi extends ApiService {
  @override
  Future<Map<String, dynamic>> getMyClassesSummary(String indexNumber) async {
    throw Exception('Unable to load student classes.');
  }
}

class _LoadedStudentApi extends ApiService {
  @override
  Future<Map<String, dynamic>> getMyClassesSummary(String indexNumber) async {
    return {
      'classes': [
        EnrolledClass(
          id: 'class-1',
          courseCode: 'BIO101',
          courseTitle: 'Biology',
          department: 'Science',
          programme: 'General',
          level: 100,
          semester: 'Semester 1',
          scheduledSession: ScheduledSessionInfo(
            id: 'session-1',
            topic: 'Cell Structure',
            venue: 'Room 2',
            startsAt: DateTime.now().add(const Duration(days: 1)),
          ),
        ),
      ],
      'pendingPhotoRequestsCount': 0,
      'pendingPhotoRequests': <PendingPhotoRequest>[],
    };
  }

  @override
  Future<Map<String, dynamic>> getAttendanceHistory(String indexNumber) async {
    final today = DateTime.now();
    return {
      'records': [
        {
          'id': 'record-present',
          'courseCode': 'BIO101',
          'courseTitle': 'Biology',
          'topic': 'Cell Structure',
          'date': today.toIso8601String(),
          'markedAt': today.toIso8601String(),
          'status': 'present',
        },
        {
          'id': 'record-absent',
          'courseCode': 'BIO101',
          'courseTitle': 'Biology',
          'topic': 'Genetics',
          'date': today.subtract(const Duration(days: 1)).toIso8601String(),
          'status': 'absent',
        },
      ],
      'totalSessions': 2,
      'attendedCount': 1,
      'percentage': 50,
      'thresholdPercentage': 75,
    };
  }
}

void main() {
  testWidgets('Dashboard shows real attendance counts and schedule details',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(402, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: S4MyClassesScreen(
          api: _LoadedStudentApi(),
          studentIndex: '5231001',
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Attendance Summary'), findsOneWidget);
    expect(find.text('Classes'), findsOneWidget);
    expect(find.text('Attended'), findsOneWidget);
    expect(find.text('Absent'), findsOneWidget);
    expect(find.text('Latest Check-in'), findsOneWidget);
    expect(find.text('Clock In'), findsNothing);
    expect(find.text('Clock Out'), findsNothing);

    await tester.tap(find.text('My Space'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('BIO101 · Cell Structure'));
    expect(find.textContaining('Room 2'), findsOneWidget);
  });

  testWidgets('Splash screen renders AttendIQ initial landing UI',
      (WidgetTester tester) async {
    final apiService = ApiService();
    final queueService = OfflineQueueService(apiService);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<ApiService>.value(value: apiService),
          ChangeNotifierProvider<OfflineQueueService>.value(
              value: queueService),
        ],
        child: const StudentAttendanceApp(),
      ),
    );
    await tester.pump();

    expect(find.text('AttendIQ'), findsOneWidget);
    expect(find.text('Get started'), findsOneWidget);
    expect(find.text('Sign in'), findsOneWidget);
  });

  testWidgets('Auth screens show provider buttons with coming-soon feedback',
      (WidgetTester tester) async {
    final apiService = ApiService();

    await tester.pumpWidget(MaterialApp(home: S1LoginScreen(api: apiService)));
    await tester.pump();
    expect(find.byKey(const ValueKey('login-logo')), findsOneWidget);
    expect(find.byType(SingleChildScrollView), findsNothing);
    expect(find.text('Welcome Back'), findsOneWidget);
    expect(find.text('Sign In'), findsOneWidget);
    expect(find.text('Google'), findsOneWidget);
    expect(find.text('Apple'), findsOneWidget);
    expect(find.byIcon(Icons.apple), findsOneWidget);
    await tester.tap(find.text('Sign In'));
    await tester.pump();
    expect(find.text('Sign-in unsuccessful'), findsOneWidget);
    expect(find.text('Got it'), findsOneWidget);
    await tester.tap(find.text('Got it'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Google'));
    await tester.pump();
    expect(find.text('Google sign-in is coming soon.'), findsOneWidget);

    await tester
        .pumpWidget(MaterialApp(home: S2RegisterScreen(api: apiService)));
    await tester.pump();
    expect(find.text('Create your account'), findsOneWidget);
    expect(find.text('Send 6-Digit Code'), findsOneWidget);
    expect(find.text('Google'), findsNothing);
    expect(find.text('Apple'), findsNothing);
    await tester.ensureVisible(find.text('Send 6-Digit Code'));
    await tester.tap(find.text('Send 6-Digit Code'));
    await tester.pump();
    expect(find.text('Registration could not continue'), findsOneWidget);
    await tester.tap(find.text('Got it'));
    await tester.pumpAndSettle();
  });

  testWidgets('App error result state exposes its message and action',
      (WidgetTester tester) async {
    var actionPressed = false;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AppErrorState(
            title: 'Request failed',
            message: 'Please try again.',
            onAction: () => actionPressed = true,
          ),
        ),
      ),
    );

    expect(find.text('Request failed'), findsOneWidget);
    expect(find.text('Please try again.'), findsOneWidget);
    await tester.tap(find.text('Got it'));
    expect(actionPressed, isTrue);
  });

  testWidgets('Dashboard load errors use the shared result dialog',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: S4MyClassesScreen(
          api: _FailingStudentApi(),
          studentIndex: '5231001',
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Classes could not load'), findsOneWidget);
    expect(find.text('Unable to load student classes.'), findsOneWidget);
    expect(find.text('Try Again'), findsOneWidget);
    expect(find.byType(BackdropFilter), findsOneWidget);
    expect(find.byType(AppErrorState), findsNothing);
  });

  testWidgets('Late check-in awaiting review shows both statuses',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(402, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: S8ResultScreen(
          result: CheckinResult(
            status: 'needs_review',
            message: 'Lecturer review is required.',
            markedAt: DateTime.now(),
            reasons: const ['LATE', 'FACE_MATCH_UNAVAILABLE'],
          ),
          courseCode: 'BIO101',
          studentIndex: '5231001',
          api: ApiService(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Late Arrival — Review Required'), findsOneWidget);
    expect(find.textContaining('BIO101'), findsOneWidget);
  });
}
