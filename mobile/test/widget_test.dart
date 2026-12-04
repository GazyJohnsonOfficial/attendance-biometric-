import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'package:student_attendance_mobile/main.dart';
import 'package:student_attendance_mobile/screens/s1_login_screen.dart';
import 'package:student_attendance_mobile/screens/s2_register_screen.dart';
import 'package:student_attendance_mobile/screens/s4_my_classes_screen.dart';
import 'package:student_attendance_mobile/screens/class_details_screen.dart';
import 'package:student_attendance_mobile/screens/s12_dispute_claim_screen.dart';
import 'package:student_attendance_mobile/screens/s8_result_screen.dart';
import 'package:student_attendance_mobile/models/student_models.dart';
import 'package:student_attendance_mobile/services/api_service.dart';
import 'package:student_attendance_mobile/services/offline_queue_service.dart';
import 'package:student_attendance_mobile/widgets/error_result.dart';
import 'package:student_attendance_mobile/widgets/floating_pill_nav.dart';

class _FailingStudentApi extends ApiService {
  @override
  Future<Map<String, dynamic>> getMyClassesSummary() async {
    throw Exception('Unable to load student classes.');
  }
}

class _FailingClaimApi extends ApiService {
  @override
  Future<Map<String, dynamic>> claimIndexNumber({
    required String indexNumber,
    required String email,
    required String fullName,
    required String reason,
  }) async {
    throw Exception('Claim endpoint unavailable.');
  }
}

class _LoadedStudentApi extends ApiService {
  @override
  Future<Map<String, dynamic>> getMyClassesSummary() async {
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
          academicYear: '2026/2027',
          lecturerName: 'Dr. Kofi Mensah',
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
  Future<Map<String, dynamic>> getAttendanceHistory() async {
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

class _RegistrationStudentApi extends ApiService {
  int verifyCalls = 0;
  String? startedPhone;

  @override
  Future<List<String>> getStudentDepartments() async => ['Computer Science'];

  @override
  Future<Map<String, dynamic>> registerStart({
    required String fullName,
    required String indexNumber,
    required String email,
    required String department,
    String? phone,
  }) async {
    startedPhone = phone;
    return {'ok': true, 'previewOtp': '123456'};
  }

  @override
  Future<StudentUser> registerVerify({
    required String indexNumber,
    required String email,
    required String code,
    required String password,
    required bool consentGiven,
    String? deviceId,
    String? deviceModel,
  }) async {
    verifyCalls += 1;
    final user = StudentUser(
      id: 'student-1',
      indexNumber: indexNumber,
      fullName: 'Ama Boateng',
      email: email,
      department: 'Computer Science',
      departmentActive: true,
      phone: startedPhone,
      biometricConsentActive: true,
    );
    currentUser = user;
    return user;
  }
}

void main() {
  testWidgets('Bottom navigation has the four main student destinations',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          bottomNavigationBar: FloatingPillNav(
            currentIndex: 0,
            onTap: (_) {},
          ),
        ),
      ),
    );

    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Attendance'), findsOneWidget);
    expect(find.text('History'), findsOneWidget);
    expect(find.text('Profile'), findsOneWidget);
    expect(find.text('Claim'), findsNothing);
  });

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

    await tester.ensureVisible(find.text('BIO101'));
    expect(find.text('Dr. Kofi Mensah'), findsOneWidget);
    expect(find.text('Academic year: 2026/2027'), findsOneWidget);

    await tester.ensureVisible(find.text('My Space'));
    await tester.tap(find.text('My Space'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('BIO101 · Cell Structure'));
    expect(find.textContaining('Room 2'), findsOneWidget);
  });

  testWidgets(
      'Enrolled class details remain available when attendance is closed',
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

    await tester.ensureVisible(find.text('BIO101'));
    await tester.tap(find.text('BIO101'));
    await tester.pumpAndSettle();

    expect(find.byType(ClassDetailsScreen), findsOneWidget);
    expect(find.text('Upcoming session'), findsOneWidget);
    expect(find.text('Lecturer'), findsOneWidget);
    expect(find.text('Dr. Kofi Mensah'), findsOneWidget);
    expect(find.text('Academic year'), findsOneWidget);
    expect(find.text('2026/2027'), findsOneWidget);
    expect(find.text('Check in'), findsNothing);
  });

  testWidgets('Identity claim errors use the authentication error dialog',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: S12DisputeClaimScreen(
          api: _FailingClaimApi(),
          indexNumber: 'BC/ICT/22/075',
          email: 'student@example.edu.gh',
          fullName: 'Ama Boateng',
        ),
      ),
    );

    await tester.tap(find.text('This Index Number Is Mine'));
    await tester.pumpAndSettle();

    expect(find.text('Claim could not be submitted'), findsOneWidget);
    expect(find.text('Claim endpoint unavailable.'), findsOneWidget);
    expect(find.text('Got it'), findsOneWidget);
  });

  testWidgets('Splash screen renders Rollcallgo initial landing UI',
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

    expect(find.text('Rollcallgo'), findsOneWidget);
    expect(find.text('Get started'), findsOneWidget);
    expect(find.text('Sign in'), findsOneWidget);
    expect(find.text('Face Match & Lecturer Review'), findsOneWidget);
  });

  testWidgets('Auth screens use account and biometric sign-in',
      (WidgetTester tester) async {
    final apiService = _RegistrationStudentApi();
    tester.view.physicalSize = const Size(800, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(MaterialApp(home: S1LoginScreen(api: apiService)));
    await tester.pump();
    expect(find.byKey(const ValueKey('login-logo')), findsOneWidget);
    expect(find.byType(SingleChildScrollView), findsNothing);
    expect(find.text('Welcome Back'), findsOneWidget);
    expect(find.text('Sign In'), findsOneWidget);
    expect(find.text('Google'), findsNothing);
    expect(find.text('Apple'), findsNothing);
    await tester.tap(find.text('Sign In'));
    await tester.pump();
    expect(find.text('Sign-in unsuccessful'), findsOneWidget);
    expect(find.text('Got it'), findsOneWidget);
    await tester.tap(find.text('Got it'));
    await tester.pumpAndSettle();
    await tester
        .pumpWidget(MaterialApp(home: S2RegisterScreen(api: apiService)));
    await tester.pump();
    expect(find.text('Create your account'), findsOneWidget);
    expect(find.text('Continue'), findsOneWidget);
    expect(find.text('Google'), findsNothing);
    expect(find.text('Apple'), findsNothing);
    expect(find.text('Department'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('department-picker')));
    await tester.pumpAndSettle();
    expect(find.text('Choose department'), findsOneWidget);
    await tester.tap(find.text('Computer Science').last);
  });

  testWidgets('Registration collects phone before email verification',
      (WidgetTester tester) async {
    final api = _RegistrationStudentApi();
    tester.view.physicalSize = const Size(402, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(home: S2RegisterScreen(api: api)),
    );
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField).at(0), 'Ama Boateng');
    await tester.enterText(find.byType(TextField).at(1), 'BC/ICT/22/O75');
    await tester.enterText(find.byType(TextField).at(2), 'ama@example.edu.gh');
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('department-picker')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Computer Science').last);
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(find.text('Add your phone number'), findsOneWidget);
    await tester.enterText(
      find.byType(TextField).first,
      '+233 24 123 4567',
    );
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Send 6-Digit Code'));
    await tester.pumpAndSettle();

    expect(api.startedPhone, '+233241234567');
    expect(find.text('Verification code: 123456'), findsOneWidget);
    await tester.enterText(find.byType(TextField).at(1), 'StrongPass12');
    await tester.enterText(find.byType(TextField).at(2), 'StrongPass12');
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byType(Checkbox).first);
    await tester.tap(find.byType(Checkbox).first);
    await tester.ensureVisible(find.text('Create Account'));
    await tester.tap(find.text('Create Account'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text('Face Enrollment'), findsOneWidget);
  });

  testWidgets('Password confirmation is required to match before verification',
      (WidgetTester tester) async {
    final api = _RegistrationStudentApi();
    tester.view.physicalSize = const Size(402, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(MaterialApp(home: S2RegisterScreen(api: api)));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).at(0), 'Ama Boateng');
    await tester.enterText(find.byType(TextField).at(1), 'BC/ICT/22/O75');
    await tester.enterText(find.byType(TextField).at(2), 'ama@example.edu.gh');
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('department-picker')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Computer Science').last);
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byType(TextField).first,
      '+233 24 123 4567',
    );
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Send 6-Digit Code'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).at(1), 'StrongPass12');
    await tester.enterText(find.byType(TextField).at(2), 'DifferentPass12');
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byType(Checkbox).first);
    await tester.tap(find.byType(Checkbox).first);
    await tester.ensureVisible(find.text('Create Account'));
    await tester.tap(find.text('Create Account'));
    await tester.pumpAndSettle();

    expect(find.text('Passwords do not match.'), findsOneWidget);
    expect(api.verifyCalls, 0);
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
            reasons: const [
              'LATE',
              'FACE_MATCH_PASSED',
              'LIVENESS_UNVERIFIED',
              'LIVENESS_MOTION_NOT_OBSERVED',
              'PAD_MODEL_UNVALIDATED',
              'PAD_MODEL_PREDICTED_SPOOF',
            ],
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
    expect(
      find.textContaining('Face similarity exceeded the provisional threshold'),
      findsOneWidget,
    );
    expect(
      find.textContaining('This is advisory only'),
      findsOneWidget,
    );
  });

  testWidgets('Liveness failures are shown together as unverified signals',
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
            reasons: const [
              'LIVENESS_UNVERIFIED',
              'LIVENESS_MOTION_NOT_OBSERVED',
              'PAD_MODEL_UNVALIDATED',
              'PAD_MODEL_UNAVAILABLE',
            ],
          ),
          courseCode: 'BIO101',
          studentIndex: '5231001',
          api: ApiService(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.textContaining(
        'The anti-spoof model could not run, and the head-turn sequence was not verified.',
      ),
      findsOneWidget,
    );
  });
}
