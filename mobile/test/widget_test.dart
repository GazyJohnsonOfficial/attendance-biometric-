import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'package:student_attendance_mobile/main.dart';
import 'package:student_attendance_mobile/models/student_models.dart';
import 'package:student_attendance_mobile/screens/onboarding_screen.dart';
import 'package:student_attendance_mobile/screens/s1_login_screen.dart';
import 'package:student_attendance_mobile/screens/s2_register_screen.dart';
import 'package:student_attendance_mobile/screens/s4_my_classes_screen.dart';
import 'package:student_attendance_mobile/screens/splash_screen.dart';
import 'package:student_attendance_mobile/services/api_service.dart';
import 'package:student_attendance_mobile/services/offline_queue_service.dart';
import 'package:student_attendance_mobile/widgets/rollcall_page_loader.dart';

void main() {
  testWidgets('Splash screen launches ROLLCALLGO assets and transitions to Onboarding',
      (WidgetTester tester) async {
    final apiService = ApiService();
    final queueService = OfflineQueueService(apiService);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<ApiService>.value(value: apiService),
          ChangeNotifierProvider<OfflineQueueService>.value(value: queueService),
        ],
        child: const StudentAttendanceApp(),
      ),
    );
    await tester.pump();

    // Verify both splash asset layers render cleanly
    expect(find.byType(Image), findsNWidgets(2));

    // Advance past the 3.8s launch animation + 220ms crossfade
    await tester.pump(const Duration(milliseconds: 3900));
    await tester.pump(const Duration(milliseconds: 350));

    expect(find.byType(OnboardingScreen), findsOneWidget);
    expect(find.text('Scan & check in\nin seconds'), findsOneWidget);
    expect(find.text('Skip'), findsOneWidget);
  });

  testWidgets('Auth screens contain no third-party login providers', (WidgetTester tester) async {
    final apiService = ApiService();

    await tester.pumpWidget(MaterialApp(home: S1LoginScreen(api: apiService)));
    await tester.pump();
    expect(find.text('Welcome back!'), findsOneWidget);
    expect(find.text('Log in'), findsWidgets);
    expect(find.textContaining('Google'), findsNothing);
    expect(find.textContaining('Apple'), findsNothing);
    expect(find.textContaining('Facebook'), findsNothing);
    expect(find.textContaining('GitHub'), findsNothing);
    expect(find.byIcon(Icons.apple), findsNothing);

    await tester.pumpWidget(MaterialApp(home: S2RegisterScreen(api: apiService)));
    await tester.pump();
    expect(find.text('Create account'), findsOneWidget);
    expect(find.textContaining('Google'), findsNothing);
    expect(find.textContaining('Apple'), findsNothing);
    expect(find.textContaining('Facebook'), findsNothing);
    expect(find.textContaining('GitHub'), findsNothing);
    expect(find.byIcon(Icons.apple), findsNothing);
  });

  testWidgets('Authenticated boot goes straight to home skeleton without blue splash screen',
      (WidgetTester tester) async {
    final apiService = ApiService();
    final queueService = OfflineQueueService(apiService);
    final signedInUser = StudentUser(
      id: 'stu-ama',
      indexNumber: '5231001',
      fullName: 'Ama Boateng',
      email: 'ama.boateng@university.edu',
      department: 'Computer Science',
      departmentActive: true,
      phone: '+233241234567',
      faceEnrolled: true,
      biometricConsentActive: true,
      boundDeviceId: 'device-1',
    );
    apiService.currentUser = signedInUser;

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<ApiService>.value(value: apiService),
          ChangeNotifierProvider<OfflineQueueService>.value(value: queueService),
        ],
        child: StudentAttendanceApp(initialUser: signedInUser),
      ),
    );
    await tester.pump(const Duration(milliseconds: 120));

    expect(find.byType(SplashScreen), findsNothing);
    expect(find.byType(S4MyClassesScreen), findsOneWidget);
    expect(find.byType(RollcallPageLoader), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });
}
