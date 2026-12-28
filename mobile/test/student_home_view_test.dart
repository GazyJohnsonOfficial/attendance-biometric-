import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:student_attendance_mobile/models/student_models.dart';
import 'package:student_attendance_mobile/screens/s11_profile_screen.dart';
import 'package:student_attendance_mobile/screens/s9_history_screen.dart';
import 'package:student_attendance_mobile/screens/student_courses_screen.dart';
import 'package:student_attendance_mobile/screens/student_home_view.dart';
import 'package:student_attendance_mobile/services/api_service.dart';
import 'package:student_attendance_mobile/widgets/rollcall_page_loader.dart';

class _FakeHistoryProfileApi extends ApiService {
  _FakeHistoryProfileApi() {
    currentUser = StudentUser(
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
  }

  @override
  Future<Map<String, dynamic>> getMyClassesSummary() async => {
        'currentSemester': 'Semester 1',
        'currentAcademicYear': '2026/2027',
        'classes': [
          {'id': 'bcsd-1', 'courseCode': 'BCSD'},
        ],
      };

  @override
  Future<Map<String, dynamic>> getBiometricStatus() async => {
        'consentActive': true,
        'faceEnrolled': true,
      };

  @override
  Future<Map<String, dynamic>> getAttendanceHistory() async => {
        'studentIndex': '5231001',
        'currentSemester': 'Semester 1',
        'currentAcademicYear': '2026/2027',
        'totalSessions': 2,
        'attendedCount': 2,
        'percentage': 100,
        'records': [
          {
            'id': 'rec-1',
            'classId': 'cs201',
            'courseCode': 'CS 201',
            'courseTitle': 'Data Structures',
            'department': 'Computer Science',
            'programme': 'BSc Computer Science',
            'level': 200,
            'semester': 'Semester 2',
            'academicYear': '2025/2026',
            'archived': true,
            'venue': 'LT 1',
            'lecturerName': 'Dr. Owusu',
            'topic': 'Binary Trees',
            'date': DateTime(2025, 11, 10, 9, 0).toIso8601String(),
            'status': 'present',
            'markedAt': DateTime(2025, 11, 10, 9, 5).toIso8601String(),
          },
          {
            'id': 'rec-2',
            'classId': 'bcsd',
            'courseCode': 'BCSD',
            'courseTitle': 'Data Visualization',
            'department': 'Computer Science',
            'programme': 'Data Management & Analytics',
            'level': 300,
            'semester': 'Semester 1',
            'academicYear': '2026/2027',
            'archived': false,
            'venue': 'Lab 3',
            'lecturerName': 'Gazy Johnson',
            'topic': 'Chart Design',
            'date': DateTime.now().toIso8601String(),
            'status': 'present',
            'markedAt': DateTime.now().toIso8601String(),
          },
        ],
        'enrolledCourses': [
          {
            'classId': 'bcsd',
            'courseCode': 'BCSD',
            'courseTitle': 'Data Visualization',
            'department': 'Computer Science',
            'programme': 'Data Management & Analytics',
            'level': 300,
            'semester': 'Semester 1',
            'academicYear': '2026/2027',
            'archived': false,
            'lecturerName': 'Gazy Johnson',
            'totalSessions': 1,
            'attendedCount': 1,
            'percentage': 100,
          },
          {
            'classId': 'cs201',
            'courseCode': 'CS 201',
            'courseTitle': 'Data Structures',
            'department': 'Computer Science',
            'programme': 'BSc Computer Science',
            'level': 200,
            'semester': 'Semester 2',
            'academicYear': '2025/2026',
            'archived': true,
            'lecturerName': 'Dr. Owusu',
            'totalSessions': 1,
            'attendedCount': 1,
            'percentage': 100,
          },
        ],
      };
}

void main() {
  testWidgets('student home shows the attendance summary metrics', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: StudentHomeView(
          greetingName: 'Taylor',
          initials: 'TJ',
          currentSemester: 'Semester 1',
          currentAcademicYear: '2026/2027',
          studentDepartment: 'Science',
          classes: [
            EnrolledClass(
              id: 'biology',
              courseCode: 'BIO101',
              courseTitle: 'Introduction to Biology',
              department: 'Science',
              programme: 'General',
              level: 100,
              semester: 'Semester 1',
              academicYear: '2026/2027',
            ),
          ],
          attendedCount: 2,
          absentCount: 1,
          latestTodayRecord: null,
          pendingPhotoRequests: const [],
          announcements: const [],
          announcementsError: null,
          isLoading: false,
          onRefresh: () async {},
          onNotificationsTap: () {},
          onPhotoRequestTap: (_) async {},
          onTabChanged: (_) {},
          onClassTap: (_) {},
          onCheckInTap: (_) {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Semester 1 · 2026/2027'), findsOneWidget);

    await tester.scrollUntilVisible(
      find.text('Attendance rate'),
      500,
      scrollable: find.byType(Scrollable).first,
    );

    expect(find.text('67%'), findsOneWidget);
    expect(find.text('2 of 3 sessions attended'), findsOneWidget);
    expect(find.text('Courses'), findsWidgets);
    expect(find.text('Absent'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('student classes tab shows programme, course, and lecturer', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: StudentCoursesScreen(
          studentIndex: '5231001',
          department: 'Computer Science',
          currentSemester: 'Semester 1',
          currentAcademicYear: '2026/2027',
          classes: [
            EnrolledClass(
              id: 'cs305',
              courseCode: 'CS 305',
              courseTitle: 'Computer Networks',
              department: 'Computer Science',
              programme: 'BSc Computer Science',
              level: 300,
              semester: 'Semester 1',
              academicYear: '2026/2027',
              lecturerName: 'Dr. Mensah',
            ),
          ],
          isLoading: false,
          onRefresh: () async {},
          onTabChanged: (_) {},
          onClassTap: (_) {},
          onCheckInTap: (_) {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('My Courses & Programme'), findsOneWidget);
    expect(find.text('BSc Computer Science'), findsWidgets);
    expect(find.text('Computer Networks'), findsOneWidget);
    expect(find.text('Dr. Mensah'), findsOneWidget);
    expect(find.text('CS 305'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('student home searches enrolled classes', (tester) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final sessionDate = DateTime.now().add(const Duration(days: 2));
    final emptyDate = sessionDate.subtract(const Duration(days: 1));

    await tester.pumpWidget(
      MaterialApp(
        home: StudentHomeView(
          greetingName: 'Taylor',
          initials: 'TJ',
          classes: [
            EnrolledClass(
              id: 'biology',
              courseCode: 'BIO101',
              courseTitle: 'Introduction to Biology',
              department: 'Science',
              programme: 'General',
              level: 100,
              semester: 'Semester 1',
              scheduledSession: ScheduledSessionInfo(
                id: 'biology-session',
                topic: 'Cell biology',
                venue: 'Room 12',
                startsAt: sessionDate,
              ),
            ),
            EnrolledClass(
              id: 'mathematics',
              courseCode: 'MATH101',
              courseTitle: 'Foundations of Mathematics',
              department: 'Science',
              programme: 'General',
              level: 100,
              semester: 'Semester 1',
            ),
          ],
          attendedCount: 0,
          absentCount: 0,
          latestTodayRecord: null,
          pendingPhotoRequests: const [],
          announcements: const [],
          announcementsError: null,
          isLoading: false,
          onRefresh: () async {},
          onNotificationsTap: () {},
          onPhotoRequestTap: (_) async {},
          onTabChanged: (_) {},
          onClassTap: (_) {},
          onCheckInTap: (_) {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Your courses,\nall in one place.'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'bio');
    await tester.pumpAndSettle();
    await tester.tap(
      find.byKey(
        ValueKey(
            'schedule-day-${emptyDate.year}-${emptyDate.month}-${emptyDate.day}'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('No sessions on this day'), findsOneWidget);

    await tester.tap(
      find.byKey(
        ValueKey(
          'schedule-day-${sessionDate.year}-${sessionDate.month}-${sessionDate.day}',
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView), const Offset(0, -1200));
    await tester.pumpAndSettle();

    expect(find.text('Cell biology'), findsOneWidget);
    expect(find.text('BIO101'), findsWidgets);
    expect(find.text('MATH101'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('student home shows multiple upcoming and cancelled lectures with course updates', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final lectureOneTime = DateTime.now().add(const Duration(days: 1, hours: 2));
    final lectureTwoTime = DateTime.now().add(const Duration(days: 1, hours: 5));

    await tester.pumpWidget(
      MaterialApp(
        home: StudentHomeView(
          greetingName: 'Ama',
          initials: 'AB',
          currentSemester: 'Semester 1',
          currentAcademicYear: '2026/2027',
          studentDepartment: 'Computer Science',
          classes: [
            EnrolledClass(
              id: 'cs305',
              courseCode: 'CS 305',
              courseTitle: 'Computer Networks',
              department: 'Computer Science',
              programme: 'BSc Computer Science',
              level: 300,
              semester: 'Semester 1',
              academicYear: '2026/2027',
              lecturerName: 'Dr. Mensah',
              scheduledSession: ScheduledSessionInfo(
                id: 's-1',
                topic: 'Routing Protocols',
                venue: 'LT 2',
                status: 'scheduled',
                startsAt: lectureOneTime,
              ),
              upcomingSessions: [
                ScheduledSessionInfo(
                  id: 's-1',
                  topic: 'Routing Protocols',
                  venue: 'LT 2',
                  status: 'scheduled',
                  startsAt: lectureOneTime,
                ),
                ScheduledSessionInfo(
                  id: 's-2',
                  topic: 'Packet Switching Lab',
                  venue: 'Net Lab 1',
                  status: 'cancelled',
                  startsAt: lectureTwoTime,
                  cancelReason: 'Department seminar conflict',
                ),
              ],
            ),
          ],
          attendedCount: 5,
          absentCount: 0,
          latestTodayRecord: null,
          pendingPhotoRequests: const [],
          announcements: const [
            {
              'title': 'Lecture cancelled: CS 305',
              'message': 'Packet Switching Lab cancelled due to seminar.',
              'courseCode': 'CS 305',
              'category': 'cancelled',
            },
          ],
          announcementsError: null,
          isLoading: false,
          onRefresh: () async {},
          onNotificationsTap: () {},
          onPhotoRequestTap: (_) async {},
          onTabChanged: (_) {},
          onClassTap: (_) {},
          onCheckInTap: (_) {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.scrollUntilVisible(
      find.text('Packet Switching Lab'),
      400,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Routing Protocols'), findsOneWidget);
    expect(find.text('Packet Switching Lab'), findsOneWidget);
    expect(find.text('Reason: Department seminar conflict'), findsOneWidget);
    expect(find.text('Cancelled'), findsOneWidget);

    await tester.scrollUntilVisible(
      find.text('Course & campus updates'),
      500,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Lecture cancelled: CS 305'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('history shows archive levels and years without 75% threshold badge', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeHistoryProfileApi();
    await tester.pumpWidget(
      MaterialApp(
        home: S9HistoryScreen(
          api: api,
          studentIndex: '5231001',
          onTabChanged: (_) {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Attendance History'), findsOneWidget);
    expect(find.textContaining('75%'), findsNothing);
    await tester.scrollUntilVisible(
      find.text('Academic Archive Filters'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Level 200'), findsWidgets);
    expect(find.text('Level 300'), findsWidgets);
    expect(find.text('2025/2026'), findsOneWidget);
    expect(find.text('2026/2027'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets('profile shows non-truncated academic term and contact details', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeHistoryProfileApi();
    await tester.pumpWidget(
      MaterialApp(
        home: S11ProfileScreen(
          api: api,
          studentIndex: '5231001',
          user: api.currentUser,
          onTabChanged: (_) {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Ama Boateng'), findsOneWidget);
    expect(find.text('Semester 1 · 2026/2027'), findsOneWidget);
    expect(find.text('ama.boateng@university.edu'), findsOneWidget);
    expect(find.text('+233241234567'), findsOneWidget);
    expect(find.text('Enrolled Courses'), findsOneWidget);
    expect(find.text('Attendance Rate'), findsOneWidget);

    await tester.scrollUntilVisible(
      find.text('Registration Portrait'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Registration Portrait'));
    await tester.pumpAndSettle();
    expect(find.text('Request photo re-capture'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('loading pages show layout skeleton and logo preloader instead of spinner', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(430, 932);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: StudentHomeView(
          greetingName: 'Ama',
          initials: 'AB',
          classes: const [],
          attendedCount: 0,
          absentCount: 0,
          latestTodayRecord: null,
          pendingPhotoRequests: const [],
          announcements: const [],
          announcementsError: null,
          isLoading: true,
          onRefresh: () async {},
          onNotificationsTap: () {},
          onPhotoRequestTap: (_) async {},
          onTabChanged: (_) {},
          onClassTap: (_) {},
          onCheckInTap: (_) {},
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 250));

    expect(find.byType(RollcallPageLoader), findsOneWidget);
    expect(find.byType(Image), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });
}
