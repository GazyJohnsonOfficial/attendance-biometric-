import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:student_attendance_mobile/models/student_models.dart';
import 'package:student_attendance_mobile/screens/student_courses_screen.dart';
import 'package:student_attendance_mobile/screens/student_home_view.dart';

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
}
