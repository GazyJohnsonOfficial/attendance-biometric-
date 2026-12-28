import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../theme/app_design.dart';
import '../widgets/app_page_route.dart';
import '../widgets/error_result.dart';
import '../widgets/floating_pill_nav.dart';
import '../widgets/rollcall_page_loader.dart';

const _homeInk = kAppDeepNavy;
const _homeIndigo = kAppRoyalBlue;
const _homeMuted = kAppTextMuted;
const _homeCanvas = Color(0xFFF4F6FB);
const _homeBorder = Color(0xFFE6ECF5);

enum _ClassFilter { all, active, upcoming }

class StudentHomeView extends StatefulWidget {
  final String greetingName;
  final String initials;
  final String currentSemester;
  final String currentAcademicYear;
  final String studentDepartment;
  final List<EnrolledClass> classes;
  final int attendedCount;
  final int absentCount;
  final AttendanceHistoryRecord? latestTodayRecord;
  final List<PendingPhotoRequest> pendingPhotoRequests;
  final List<Map<String, dynamic>> announcements;
  final String? announcementsError;
  final bool isLoading;
  final Future<void> Function() onRefresh;
  final VoidCallback onNotificationsTap;
  final Future<void> Function(PendingPhotoRequest) onPhotoRequestTap;
  final ValueChanged<int> onTabChanged;
  final ValueChanged<EnrolledClass> onClassTap;
  final ValueChanged<EnrolledClass> onCheckInTap;

  const StudentHomeView({
    super.key,
    required this.greetingName,
    required this.initials,
    this.currentSemester = '',
    this.currentAcademicYear = '',
    this.studentDepartment = '',
    required this.classes,
    required this.attendedCount,
    required this.absentCount,
    required this.latestTodayRecord,
    required this.pendingPhotoRequests,
    required this.announcements,
    required this.announcementsError,
    required this.isLoading,
    required this.onRefresh,
    required this.onNotificationsTap,
    required this.onPhotoRequestTap,
    required this.onTabChanged,
    required this.onClassTap,
    required this.onCheckInTap,
  });

  @override
  State<StudentHomeView> createState() => _StudentHomeViewState();
}

class _StudentHomeViewState extends State<StudentHomeView> {
  final _searchController = TextEditingController();
  String _searchQuery = '';
  _ClassFilter _classFilter = _ClassFilter.all;
  DateTime _selectedDate = DateTime.now();
  bool _didInitializeScheduleDate = false;
  bool _announcementErrorDismissed = false;

  @override
  void didUpdateWidget(covariant StudentHomeView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.announcementsError != widget.announcementsError) {
      _announcementErrorDismissed = false;
    }
    if (_didInitializeScheduleDate || widget.isLoading) return;

    _selectInitialScheduleDate();
    _didInitializeScheduleDate = true;
  }

  @override
  void initState() {
    super.initState();
    if (!widget.isLoading) {
      _selectInitialScheduleDate();
      _didInitializeScheduleDate = true;
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<ScheduledSessionInfo> _sessionsForCourse(EnrolledClass course) {
    if (course.upcomingSessions.isNotEmpty) {
      return course.upcomingSessions;
    }
    if (course.scheduledSession != null) {
      return [course.scheduledSession!];
    }
    return const [];
  }

  void _selectInitialScheduleDate() {
    final now = DateTime.now();
    final upcoming = <ScheduledSessionInfo>[];
    for (final course in widget.classes) {
      for (final session in _sessionsForCourse(course)) {
        if (!session.isCancelled && session.startsAt.isAfter(now)) {
          upcoming.add(session);
        }
      }
    }
    upcoming.sort((a, b) => a.startsAt.compareTo(b.startsAt));
    if (upcoming.isNotEmpty) {
      _selectedDate = _dateOnly(upcoming.first.startsAt);
    }
  }

  EnrolledClass? get _activeClass {
    for (final course in widget.classes) {
      if (course.activeSession?.status == 'open') return course;
    }
    return null;
  }

  List<EnrolledClass> get _filteredClasses {
    final query = _searchQuery.trim().toLowerCase();
    final now = DateTime.now();
    return widget.classes.where((course) {
      final matchesQuery = query.isEmpty ||
          course.courseCode.toLowerCase().contains(query) ||
          course.courseTitle.toLowerCase().contains(query) ||
          course.lecturerName.toLowerCase().contains(query);
      if (!matchesQuery) return false;

      switch (_classFilter) {
        case _ClassFilter.all:
          return true;
        case _ClassFilter.active:
          return course.activeSession?.status == 'open';
        case _ClassFilter.upcoming:
          return _sessionsForCourse(course)
              .any((s) => !s.isCancelled && s.startsAt.isAfter(now));
      }
    }).toList();
  }

  List<_DayScheduledLecture> get _selectedDaySessions {
    final selectedDay = _dateOnly(_selectedDate);
    final entries = <_DayScheduledLecture>[];
    for (final course in _filteredClasses) {
      for (final session in _sessionsForCourse(course)) {
        if (_dateOnly(session.startsAt) == selectedDay) {
          entries.add(_DayScheduledLecture(course: course, session: session));
        }
      }
    }
    entries.sort((a, b) => a.session.startsAt.compareTo(b.session.startsAt));
    return entries;
  }

  Future<void> _showClassFilters() async {
    final selected = await showModalBottomSheet<_ClassFilter>(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(22, 16, 22, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 38,
                  height: 4,
                  decoration: BoxDecoration(
                    color: _homeBorder,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
              const SizedBox(height: 22),
              const Text(
                'Filter courses',
                style: TextStyle(
                  color: _homeInk,
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 12),
              _FilterOption(
                title: 'All courses',
                icon: Icons.grid_view_rounded,
                selected: _classFilter == _ClassFilter.all,
                onTap: () => Navigator.pop(context, _ClassFilter.all),
              ),
              _FilterOption(
                title: 'Open attendance sessions',
                icon: Icons.qr_code_2_rounded,
                selected: _classFilter == _ClassFilter.active,
                onTap: () => Navigator.pop(context, _ClassFilter.active),
              ),
              _FilterOption(
                title: 'Upcoming sessions',
                icon: Icons.calendar_today_rounded,
                selected: _classFilter == _ClassFilter.upcoming,
                onTap: () => Navigator.pop(context, _ClassFilter.upcoming),
              ),
            ],
          ),
        ),
      ),
    );
    if (selected != null && mounted) {
      setState(() => _classFilter = selected);
    }
  }

  DateTime _dateOnly(DateTime dateTime) {
    final local = dateTime.toLocal();
    return DateTime(local.year, local.month, local.day);
  }

  DateTime get _weekStart {
    final date = _dateOnly(_selectedDate);
    return date.subtract(Duration(days: date.weekday - DateTime.monday));
  }

  String _sessionTime(DateTime dateTime) {
    final local = dateTime.toLocal();
    final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
    final minute = local.minute.toString().padLeft(2, '0');
    return '$hour:$minute ${local.hour < 12 ? 'AM' : 'PM'}';
  }

  String _monthLabel(DateTime dateTime) {
    const months = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    return '${months[dateTime.month - 1]} ${dateTime.year}';
  }

  bool _hasSessionOn(DateTime date) {
    final selectedDay = _dateOnly(date);
    return _filteredClasses.any(
      (course) => _sessionsForCourse(course)
          .any((s) => _dateOnly(s.startsAt) == selectedDay),
    );
  }

  @override
  Widget build(BuildContext context) {
    final activeClass = _activeClass;
    final daySessions = _selectedDaySessions;
    final filtered = _filteredClasses;

    return Scaffold(
      backgroundColor: _homeCanvas,
      extendBody: true,
      body: SafeArea(
        bottom: false,
        child: SmoothContentReveal(
          child: widget.isLoading
              ? const RollcallPageLoader(
                  key: ValueKey('home-loader'),
                  type: RollcallSkeletonType.home,
                  padding: EdgeInsets.fromLTRB(22, 14, 22, 124),
                )
              : RefreshIndicator(
                  key: const ValueKey('home-content'),
                  color: _homeIndigo,
                onRefresh: widget.onRefresh,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(22, 14, 22, 124),
                  children: [
                    _buildHeader(),
                    const SizedBox(height: 16),
                    _buildAcademicTermPill(),
                    const SizedBox(height: 16),
                    const Text(
                      'Your courses,\nall in one place.',
                      style: TextStyle(
                        color: _homeInk,
                        fontSize: 33,
                        height: 1.12,
                        letterSpacing: -0.8,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Stay on top of attendance and what is coming up.',
                      style: TextStyle(
                        color: _homeMuted,
                        fontSize: 14,
                        height: 1.45,
                      ),
                    ),
                    const SizedBox(height: 20),
                    _buildSearchField(),
                    if (widget.pendingPhotoRequests.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      _PhotoRequestNotice(
                        request: widget.pendingPhotoRequests.first,
                        onTap: () => widget.onPhotoRequestTap(
                            widget.pendingPhotoRequests.first),
                      ),
                    ],
                    const SizedBox(height: 20),
                    _buildAttendanceFeature(activeClass),
                    const SizedBox(height: 24),
                    _buildScheduleHeader(),
                    const SizedBox(height: 14),
                    _buildWeekSelector(),
                    const SizedBox(height: 12),
                    if (daySessions.isEmpty)
                      const _EmptyStateCard(
                        icon: Icons.calendar_month_outlined,
                        title: 'No sessions on this day',
                        message:
                            'Choose another day or check back when your lecturer schedules a session.',
                      )
                    else
                      _buildDailyTimeline(daySessions),
                    const SizedBox(height: 12),
                    _buildJoinSessionAction(activeClass, daySessions),
                    const SizedBox(height: 26),
                    _buildSectionTitle(
                      'Attendance overview',
                      trailing: 'View history',
                      onTrailingTap: () => widget.onTabChanged(3),
                    ),
                    const SizedBox(height: 12),
                    _AttendanceRateCard(
                      attended: widget.attendedCount,
                      total: widget.attendedCount + widget.absentCount,
                      onTap: () => widget.onTabChanged(3),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: GestureDetector(
                            onTap: () => widget.onTabChanged(1),
                            child: _OverviewStatCard(
                              label: 'Courses',
                              value: widget.classes.length.toString(),
                              icon: Icons.menu_book_rounded,
                              color: const Color(0xFFEEF2FF),
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _OverviewStatCard(
                            label: 'Absent',
                            value: widget.absentCount.toString(),
                            icon: Icons.event_busy_outlined,
                            color: const Color(0xFFFFF0EF),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 18),
                    _buildSectionTitle(
                      'My courses',
                      trailing: 'See all',
                      onTrailingTap: () => widget.onTabChanged(1),
                    ),
                    const SizedBox(height: 12),
                    if (filtered.isEmpty)
                      _EmptyStateCard(
                        icon: Icons.search_off_rounded,
                        title: widget.classes.isEmpty
                            ? 'No courses linked yet'
                            : 'No matching courses',
                        message: widget.classes.isEmpty
                            ? 'Your courses will appear here when your index number is added to a course roster.'
                            : 'Try another course name or change the course filter.',
                      )
                    else
                      ...filtered.map(
                        (course) => Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: _StudentClassCard(
                            course: course,
                            onTap: () => widget.onClassTap(course),
                          ),
                        ),
                      ),
                    if (widget.announcementsError != null &&
                        !_announcementErrorDismissed) ...[
                      const SizedBox(height: 14),
                      AppErrorState(
                        title: 'Campus updates unavailable',
                        message: widget.announcementsError!,
                        actionLabel: 'Got it',
                        onAction: () => setState(
                          () => _announcementErrorDismissed = true,
                        ),
                      ),
                    ],
                    if (widget.announcements.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      _buildSectionTitle(
                        'Course & campus updates',
                        trailing: 'See all',
                        onTrailingTap: widget.onNotificationsTap,
                      ),
                      const SizedBox(height: 12),
                      ...widget.announcements.take(3).map(
                            (announcement) => Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: _AnnouncementCard(
                                announcement: announcement,
                                onTap: widget.onNotificationsTap,
                              ),
                            ),
                          ),
                    ],
                  ],
                ),
              ),
        ),
      ),
      bottomNavigationBar: FloatingPillNav(
        currentIndex: 0,
        onTap: widget.onTabChanged,
      ),
    );
  }

  String _formatSemesterTitle(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return '';
    return trimmed
        .split(' ')
        .where((w) => w.isNotEmpty)
        .map((w) => w[0].toUpperCase() + w.substring(1))
        .join(' ');
  }

  Widget _buildAcademicTermPill() {
    final fallbackClass = widget.classes.isNotEmpty ? widget.classes.first : null;
    final rawSemester = widget.currentSemester.trim().isNotEmpty
        ? widget.currentSemester.trim()
        : (fallbackClass?.semester.trim().isNotEmpty == true
            ? fallbackClass!.semester.trim()
            : 'Current Semester');
    final semester = _formatSemesterTitle(rawSemester);
    final academicYear = widget.currentAcademicYear.trim().isNotEmpty
        ? widget.currentAcademicYear.trim()
        : (fallbackClass?.academicYear.trim() ?? '');
    final termText = academicYear.isNotEmpty
        ? '$semester · $academicYear'
        : semester;
    final department = widget.studentDepartment.trim().isNotEmpty
        ? widget.studentDepartment.trim()
        : (fallbackClass?.department.trim() ?? '');

    return GestureDetector(
      onTap: () => widget.onTabChanged(1),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          boxShadow: const [
            BoxShadow(
              color: Color(0x090F172A),
              blurRadius: 14,
              offset: Offset(0, 4),
            ),
          ],
        ),
        child: Row(
          children: [
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(
                color: const Color(0xFFEEF2FF),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(
                Icons.calendar_month_rounded,
                size: 16,
                color: _homeIndigo,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    termText,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: _homeInk,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  if (department.isNotEmpty)
                    Text(
                      department,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: _homeMuted,
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                ],
              ),
            ),
            const Icon(
              Icons.chevron_right_rounded,
              size: 18,
              color: _homeMuted,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return Row(
      children: [
        CircleAvatar(
          radius: 21,
          backgroundColor: const Color(0xFFEEF2FF),
          child: Text(
            widget.initials,
            style: const TextStyle(
              color: _homeIndigo,
              fontSize: 13,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'GOOD TO SEE YOU',
                style: TextStyle(
                  color: _homeMuted,
                  fontSize: 9,
                  letterSpacing: 1.1,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                'Hi, ${widget.greetingName}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  color: _homeInk,
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
        _RoundIconButton(
          icon: Icons.notifications_none_rounded,
          onTap: widget.onNotificationsTap,
          showDot: widget.pendingPhotoRequests.isNotEmpty ||
              widget.announcements.isNotEmpty,
          semanticLabel: 'Notifications',
        ),
      ],
    );
  }

  Widget _buildScheduleHeader() {
    const weekdays = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ];
    const months = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    final selectedDay =
        '${weekdays[_selectedDate.weekday - 1]} ${_selectedDate.day} ${months[_selectedDate.month - 1]}';
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Course schedule',
                style: TextStyle(
                  color: _homeInk,
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                selectedDay,
                style: const TextStyle(
                  color: _homeMuted,
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
        Text(
          _monthLabel(_selectedDate),
          style: const TextStyle(
            color: _homeMuted,
            fontSize: 10,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(width: 6),
        _WeekArrowButton(
          tooltip: 'Previous week',
          icon: Icons.chevron_left_rounded,
          onTap: () => setState(
            () =>
                _selectedDate = _selectedDate.subtract(const Duration(days: 7)),
          ),
        ),
        const SizedBox(width: 6),
        _WeekArrowButton(
          tooltip: 'Next week',
          icon: Icons.chevron_right_rounded,
          onTap: () => setState(
            () => _selectedDate = _selectedDate.add(const Duration(days: 7)),
          ),
        ),
      ],
    );
  }

  Widget _buildWeekSelector() {
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    final weekStart = _weekStart;
    final selectedDay = _dateOnly(_selectedDate);
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: List.generate(7, (index) {
        final date = weekStart.add(Duration(days: index));
        final isSelected = date == selectedDay;
        final hasSession = _hasSessionOn(date);
        return Expanded(
          child: Padding(
            padding: EdgeInsets.only(right: index == 6 ? 0 : 5),
            child: Material(
              color: Colors.transparent,
              child: InkWell(
                key: ValueKey(
                  'schedule-day-${date.year}-${date.month}-${date.day}',
                ),
                onTap: () => setState(() => _selectedDate = date),
                borderRadius: BorderRadius.circular(15),
                child: SizedBox(
                  height: 66,
                  child: Column(
                    children: [
                      Text(
                        weekdays[index],
                        style: TextStyle(
                          color: isSelected ? _homeIndigo : _homeMuted,
                          fontSize: 10,
                          fontWeight:
                              isSelected ? FontWeight.w700 : FontWeight.w500,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Container(
                        width: 34,
                        height: 34,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: isSelected ? _homeIndigo : Colors.white,
                          shape: BoxShape.circle,
                        ),
                        child: Text(
                          date.day.toString(),
                          style: TextStyle(
                            color: isSelected ? Colors.white : _homeInk,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      const SizedBox(height: 3),
                      Container(
                        width: 14,
                        height: 3,
                        decoration: BoxDecoration(
                          color: hasSession
                              ? (isSelected
                                  ? _homeIndigo
                                  : const Color(0xFFE59B3D))
                              : Colors.transparent,
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      }),
    );
  }

  Widget _buildDailyTimeline(List<_DayScheduledLecture> sessions) {
    return Column(
      children: List.generate(sessions.length, (index) {
        final entry = sessions[index];
        final course = entry.course;
        final session = entry.session;
        final isCancelled = session.isCancelled;
        final isLive =
            !isCancelled &&
            (session.isOpen ||
                (course.activeSession?.status == 'open' &&
                    course.activeSession?.id == session.id));
        final detail = [
          session.venue,
          if (course.lecturerName.isNotEmpty) course.lecturerName,
        ].where((value) => value.trim().isNotEmpty).join(' · ');
        return Column(
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(
                  width: 52,
                  child: Padding(
                    padding: const EdgeInsets.only(top: 5),
                    child: Text(
                      _sessionTime(session.startsAt),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: isCancelled ? const Color(0xFFB91C1C) : _homeMuted,
                        fontSize: 10,
                        fontWeight: FontWeight.w600,
                        decoration: isCancelled ? TextDecoration.lineThrough : null,
                      ),
                    ),
                  ),
                ),
                SizedBox(
                  width: 22,
                  child: Padding(
                    padding: const EdgeInsets.only(top: 5),
                    child: Container(
                      width: 20,
                      height: 20,
                      decoration: BoxDecoration(
                        color: isCancelled
                            ? const Color(0xFFFEE2E2)
                            : isLive
                                ? const Color(0xFFECFDF5)
                                : const Color(0xFFEEF2FF),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Icon(
                        isCancelled
                            ? Icons.event_busy_rounded
                            : isLive
                                ? Icons.qr_code_scanner_rounded
                                : Icons.event_available_rounded,
                        size: 12,
                        color: isCancelled
                            ? const Color(0xFFDC2626)
                            : isLive
                                ? const Color(0xFF059669)
                                : _homeIndigo,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _UpcomingSessionCard(
                    course: course,
                    session: session,
                    detailLabel: detail.isEmpty ? 'Attendance session' : detail,
                    onTap: () => widget.onClassTap(course),
                    actionLabel: isCancelled
                        ? 'View notice'
                        : isLive
                            ? 'Check in'
                            : 'View course',
                    onActionTap: () {
                      if (isLive) {
                        widget.onCheckInTap(course);
                      } else {
                        widget.onClassTap(course);
                      }
                    },
                  ),
                ),
              ],
            ),
            if (index < sessions.length - 1)
              const Row(
                children: [
                  SizedBox(width: 52),
                  SizedBox(
                    width: 22,
                    child: Center(
                      child: SizedBox(
                        width: 1.5,
                        height: 14,
                        child: ColoredBox(color: _homeBorder),
                      ),
                    ),
                  ),
                  SizedBox(width: 8),
                  Expanded(child: SizedBox(height: 14)),
                ],
              ),
          ],
        );
      }),
    );
  }

  Widget _buildJoinSessionAction(
    EnrolledClass? activeClass,
    List<_DayScheduledLecture> daySessions,
  ) {
    final targetClass = activeClass ??
        (daySessions.isNotEmpty
            ? daySessions.first.course
            : widget.classes.isNotEmpty
                ? widget.classes.first
                : null);
    final enabled = targetClass != null;
    return Material(
      color: enabled ? _homeIndigo : Colors.white,
      borderRadius: BorderRadius.circular(19),
      child: InkWell(
        onTap:
            targetClass == null ? null : () => widget.onCheckInTap(targetClass),
        borderRadius: BorderRadius.circular(19),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(19),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0C0F172A),
                blurRadius: 16,
                offset: Offset(0, 5),
              ),
            ],
          ),
          child: Row(
            children: [
              Icon(
                Icons.qr_code_scanner_rounded,
                color: enabled ? Colors.white : _homeMuted,
                size: 21,
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Join a session',
                      style: TextStyle(
                        color: enabled ? Colors.white : _homeInk,
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      enabled
                          ? 'Scan the course QR or enter its session code'
                          : 'Your course will appear here when linked to your account',
                      maxLines: 2,
                      style: TextStyle(
                        color: enabled ? Colors.white70 : _homeMuted,
                        fontSize: 10,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(
                Icons.arrow_forward_rounded,
                color: enabled ? Colors.white : _homeMuted,
                size: 18,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSearchField() {
    return Row(
      children: [
        Expanded(
          child: Container(
            height: 50,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(18),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x090F172A),
                  blurRadius: 14,
                  offset: Offset(0, 4),
                ),
              ],
            ),
            child: TextField(
              controller: _searchController,
              onChanged: (value) => setState(() => _searchQuery = value),
              textInputAction: TextInputAction.search,
              style: const TextStyle(color: _homeInk, fontSize: 14),
              decoration: InputDecoration(
                border: InputBorder.none,
                hintText: 'Search your courses',
                hintStyle: const TextStyle(color: _homeMuted, fontSize: 13),
                prefixIcon: const Icon(
                  Icons.search_rounded,
                  color: _homeMuted,
                  size: 20,
                ),
                suffixIcon: _searchQuery.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'Clear search',
                        onPressed: () {
                          _searchController.clear();
                          setState(() => _searchQuery = '');
                        },
                        icon: const Icon(
                          Icons.close_rounded,
                          size: 18,
                          color: _homeMuted,
                        ),
                      ),
                contentPadding: const EdgeInsets.symmetric(vertical: 14),
              ),
            ),
          ),
        ),
        const SizedBox(width: 9),
        Material(
          color: _classFilter != _ClassFilter.all
              ? kAppRollcallOrange
              : _homeIndigo,
          borderRadius: BorderRadius.circular(16),
          child: InkWell(
            onTap: _showClassFilters,
            borderRadius: BorderRadius.circular(16),
            child: const SizedBox(
              width: 50,
              height: 50,
              child: Icon(Icons.tune_rounded, color: Colors.white, size: 20),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildAttendanceFeature(EnrolledClass? activeClass) {
    final isOpen = activeClass != null;
    final todayRecord = widget.latestTodayRecord;
    return Container(
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF0A1445), kAppDeepNavy, Color(0xFF1D3B8B)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(24),
        boxShadow: [
          BoxShadow(
            color: kAppDeepNavy.withValues(alpha: 0.22),
            blurRadius: 24,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: Stack(
          children: [
            Positioned(
              right: -34,
              top: -50,
              child: Container(
                width: 140,
                height: 140,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.06),
                  shape: BoxShape.circle,
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(19),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 34,
                        height: 34,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.15),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          isOpen
                              ? Icons.fingerprint_rounded
                              : Icons.fact_check_outlined,
                          color: Colors.white,
                          size: 18,
                        ),
                      ),
                      const SizedBox(width: 9),
                      Text(
                        isOpen ? 'ATTENDANCE OPEN' : 'YOUR ATTENDANCE',
                        style: const TextStyle(
                          color: Colors.white70,
                          fontSize: 10,
                          letterSpacing: 1,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const Spacer(),
                      if (isOpen)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 5,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.qr_code_2_rounded,
                                color: Colors.white,
                                size: 12,
                              ),
                              SizedBox(width: 4),
                              Text(
                                'OPEN',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 0.7,
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Text(
                    isOpen
                        ? activeClass.courseTitle
                        : todayRecord == null
                            ? 'Ready for your next course?'
                            : 'You checked in today',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 19,
                      height: 1.2,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 5),
                  Text(
                    isOpen
                        ? '${activeClass.courseCode} · ${activeClass.activeSession!.venue}'
                        : todayRecord == null
                            ? 'A check-in button will appear here when a lecturer opens a session.'
                            : '${todayRecord.courseCode} · ${_formatTime(todayRecord.markedAt ?? todayRecord.date)}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Colors.white70,
                      fontSize: 12,
                      height: 1.45,
                    ),
                  ),
                  const SizedBox(height: 17),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Material(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(24),
                      child: InkWell(
                        onTap: isOpen
                            ? () => widget.onCheckInTap(activeClass)
                            : () => widget.onTabChanged(3),
                        borderRadius: BorderRadius.circular(24),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 15,
                            vertical: 10,
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                isOpen ? 'Check in now' : 'View attendance',
                                style: const TextStyle(
                                  color: _homeIndigo,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(width: 7),
                              const Icon(
                                Icons.arrow_forward_rounded,
                                color: _homeIndigo,
                                size: 15,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSectionTitle(
    String title, {
    String? trailing,
    VoidCallback? onTrailingTap,
  }) {
    return Row(
      children: [
        Expanded(
          child: Text(
            title,
            style: const TextStyle(
              color: _homeInk,
              fontSize: 17,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        if (trailing != null)
          if (onTrailingTap == null)
            Text(
              trailing,
              style: const TextStyle(
                color: _homeMuted,
                fontSize: 11,
                fontWeight: FontWeight.w600,
              ),
            )
          else
            InkWell(
              onTap: onTrailingTap,
              borderRadius: BorderRadius.circular(8),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      trailing,
                      style: const TextStyle(
                        color: _homeIndigo,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(width: 2),
                    const Icon(
                      Icons.chevron_right_rounded,
                      color: _homeIndigo,
                      size: 15,
                    ),
                  ],
                ),
              ),
            ),
      ],
    );
  }

  String _formatTime(DateTime dateTime) {
    final local = dateTime.toLocal();
    final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
    final minute = local.minute.toString().padLeft(2, '0');
    return '$hour:$minute ${local.hour < 12 ? 'AM' : 'PM'}';
  }
}

class _RoundIconButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;
  final bool showDot;
  final String semanticLabel;

  const _RoundIconButton({
    required this.icon,
    required this.onTap,
    required this.semanticLabel,
    this.showDot = false,
  });

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: semanticLabel,
      button: true,
      child: Material(
        color: showDot ? const Color(0xFFEEF2FF) : Colors.white,
        shape: const CircleBorder(),
        child: InkWell(
          onTap: onTap,
          customBorder: const CircleBorder(),
          child: SizedBox(
            width: 42,
            height: 42,
            child: Icon(
              showDot ? Icons.notifications_active_rounded : icon,
              color: showDot ? _homeIndigo : _homeInk,
              size: 20,
            ),
          ),
        ),
      ),
    );
  }
}

class _WeekArrowButton extends StatelessWidget {
  final String tooltip;
  final IconData icon;
  final VoidCallback onTap;

  const _WeekArrowButton({
    required this.tooltip,
    required this.icon,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: tooltip,
      visualDensity: VisualDensity.compact,
      onPressed: onTap,
      icon: Icon(icon, color: _homeInk, size: 20),
      style: IconButton.styleFrom(
        backgroundColor: Colors.white,
        shape: const CircleBorder(),
      ),
    );
  }
}

class _AttendanceRateCard extends StatelessWidget {
  final int attended;
  final int total;
  final VoidCallback onTap;

  const _AttendanceRateCard({
    required this.attended,
    required this.total,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final rate = total == 0 ? null : attended / total;
    final rateLabel = rate == null ? '--' : '${(rate * 100).round()}%';

    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0A0F172A),
                blurRadius: 16,
                offset: Offset(0, 5),
              ),
            ],
          ),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Attendance rate',
                      style: TextStyle(
                        color: _homeInk,
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      total == 0
                          ? 'No attendance sessions recorded yet'
                          : '$attended of $total sessions attended',
                      style: const TextStyle(
                        color: _homeMuted,
                        fontSize: 11,
                        height: 1.4,
                      ),
                    ),
                    const SizedBox(height: 11),
                    const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          'View attendance history',
                          style: TextStyle(
                            color: _homeIndigo,
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        SizedBox(width: 3),
                        Icon(
                          Icons.arrow_forward_rounded,
                          color: _homeIndigo,
                          size: 12,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 14),
              SizedBox(
                width: 68,
                height: 68,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    SizedBox(
                      width: 66,
                      height: 66,
                      child: CircularProgressIndicator(
                        value: rate ?? 0,
                        strokeWidth: 6,
                        strokeCap: StrokeCap.round,
                        backgroundColor: const Color(0xFFEEF2FF),
                        valueColor:
                            const AlwaysStoppedAnimation<Color>(_homeIndigo),
                      ),
                    ),
                    Text(
                      rateLabel,
                      style: const TextStyle(
                        color: _homeInk,
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _OverviewStatCard extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  final Color color;

  const _OverviewStatCard({
    required this.label,
    required this.value,
    required this.icon,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 13, 10, 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0A0F172A),
            blurRadius: 14,
            offset: Offset(0, 4),
          ),
        ],
      ),
      child: Row(
        children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: color,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: _homeIndigo, size: 18),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  value,
                  style: const TextStyle(
                    color: _homeInk,
                    fontSize: 19,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: _homeMuted, fontSize: 10),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _DayScheduledLecture {
  final EnrolledClass course;
  final ScheduledSessionInfo session;

  const _DayScheduledLecture({
    required this.course,
    required this.session,
  });
}

class _UpcomingSessionCard extends StatelessWidget {
  final EnrolledClass course;
  final ScheduledSessionInfo session;
  final String detailLabel;
  final VoidCallback onTap;
  final String actionLabel;
  final VoidCallback onActionTap;

  const _UpcomingSessionCard({
    required this.course,
    required this.session,
    required this.detailLabel,
    required this.onTap,
    required this.actionLabel,
    required this.onActionTap,
  });

  @override
  Widget build(BuildContext context) {
    final isCancelled = session.isCancelled;
    final isLive =
        !isCancelled &&
        (session.isOpen ||
            (course.activeSession?.status == 'open' &&
                course.activeSession?.id == session.id));
    final badgeColor = isCancelled
        ? const Color(0xFFDC2626)
        : isLive
            ? const Color(0xFF059669)
            : _homeIndigo;
    final badgeBg = isCancelled
        ? const Color(0xFFFEE2E2)
        : isLive
            ? const Color(0xFFECFDF5)
            : const Color(0xFFEEF2FF);
    final statusLabel = isCancelled
        ? 'Cancelled'
        : isLive
            ? 'Open now'
            : 'Scheduled';
    return Material(
      color: isCancelled ? const Color(0xFFFFFBFB) : Colors.white,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0A0F172A),
                blurRadius: 14,
                offset: Offset(0, 4),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: badgeBg,
                      borderRadius: BorderRadius.circular(13),
                    ),
                    child: Icon(
                      isCancelled
                          ? Icons.event_busy_rounded
                          : isLive
                              ? Icons.qr_code_2_rounded
                              : Icons.event_available_rounded,
                      color: badgeColor,
                      size: 19,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                course.courseCode,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  color: badgeColor,
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 0.5,
                                ),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 7,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: badgeBg,
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Text(
                                statusLabel,
                                style: TextStyle(
                                  color: badgeColor,
                                  fontSize: 9,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(
                          session.topic,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: _homeInk,
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            decoration:
                                isCancelled ? TextDecoration.lineThrough : null,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                detailLabel,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: _homeMuted, fontSize: 10),
              ),
              if (isCancelled &&
                  (session.cancelReason?.trim().isNotEmpty ?? false)) ...[
                const SizedBox(height: 6),
                Text(
                  'Reason: ${session.cancelReason!.trim()}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Color(0xFFB91C1C),
                    fontSize: 10.5,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
              const SizedBox(height: 9),
              InkWell(
                onTap: onActionTap,
                borderRadius: BorderRadius.circular(20),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 7,
                  ),
                  decoration: BoxDecoration(
                    color: isCancelled ? const Color(0xFFDC2626) : _homeIndigo,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        actionLabel,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(width: 5),
                      const Icon(
                        Icons.arrow_forward_rounded,
                        color: Colors.white,
                        size: 12,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StudentClassCard extends StatelessWidget {
  final EnrolledClass course;
  final VoidCallback onTap;

  const _StudentClassCard({required this.course, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final isOpen = course.activeSession?.status == 'open';
    final isUpcoming =
        course.scheduledSession?.startsAt.isAfter(DateTime.now()) ?? false;
    final badge = isOpen
        ? 'Session open'
        : isUpcoming
            ? 'Upcoming'
            : 'Enrolled';
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Container(
          padding: const EdgeInsets.all(15),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0A0F172A),
                blurRadius: 14,
                offset: Offset(0, 4),
              ),
            ],
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 43,
                height: 43,
                decoration: BoxDecoration(
                  color: isOpen
                      ? const Color(0xFFE8F6EE)
                      : const Color(0xFFEEF2FF),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(
                  isOpen
                      ? Icons.play_circle_outline_rounded
                      : Icons.menu_book_rounded,
                  color: isOpen ? const Color(0xFF2E8B57) : _homeIndigo,
                  size: 20,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            course.courseCode,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: _homeIndigo,
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.5,
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: isOpen
                                ? const Color(0xFFE8F6EE)
                                : const Color(0xFFF1F1F7),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Text(
                            badge,
                            style: TextStyle(
                              color:
                                  isOpen ? const Color(0xFF2E8B57) : _homeMuted,
                              fontSize: 9,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 5),
                    Text(
                      course.courseTitle,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: _homeInk,
                        fontSize: 14,
                        height: 1.25,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 7),
                    Text(
                      course.lecturerName.isNotEmpty
                          ? course.lecturerName
                          : 'Lecturer not listed',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: _homeMuted, fontSize: 11),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 4),
              const Icon(
                Icons.chevron_right_rounded,
                color: _homeMuted,
                size: 20,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _AnnouncementCard extends StatelessWidget {
  final Map<String, dynamic> announcement;
  final VoidCallback? onTap;

  const _AnnouncementCard({required this.announcement, this.onTap});

  @override
  Widget build(BuildContext context) {
    final title = announcement['title']?.toString().trim() ?? '';
    final message = announcement['message']?.toString().trim() ?? '';
    final courseCode = announcement['courseCode']?.toString().trim() ?? '';
    final category = announcement['category']?.toString().trim() ?? '';
    final isCancelled = category == 'cancelled';
    final isOpen = category == 'attendance_open' || category == 'attendance_alert';
    final accentColor = isCancelled
        ? const Color(0xFFDC2626)
        : isOpen
            ? const Color(0xFF059669)
            : _homeIndigo;
    final badgeBg = isCancelled
        ? const Color(0xFFFEE2E2)
        : isOpen
            ? const Color(0xFFECFDF5)
            : const Color(0xFFEEF2FF);
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Container(
          padding: const EdgeInsets.all(15),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0A0F172A),
                blurRadius: 14,
                offset: Offset(0, 4),
              ),
            ],
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: badgeBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  isCancelled
                      ? Icons.event_busy_rounded
                      : isOpen
                          ? Icons.qr_code_rounded
                          : Icons.campaign_outlined,
                  color: accentColor,
                  size: 18,
                ),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (courseCode.isNotEmpty) ...[
                      Text(
                        courseCode,
                        style: TextStyle(
                          color: accentColor,
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.4,
                        ),
                      ),
                      const SizedBox(height: 2),
                    ],
                    if (title.isNotEmpty)
                      Text(
                        title,
                        style: const TextStyle(
                          color: _homeInk,
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    if (title.isNotEmpty && message.isNotEmpty)
                      const SizedBox(height: 4),
                    if (message.isNotEmpty)
                      Text(
                        message,
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: _homeMuted,
                          fontSize: 11,
                          height: 1.4,
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PhotoRequestNotice extends StatelessWidget {
  final PendingPhotoRequest request;
  final VoidCallback onTap;

  const _PhotoRequestNotice({required this.request, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: const Color(0xFFFFF8E8),
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(13),
          child: Row(
            children: [
              const Icon(
                Icons.verified_user_outlined,
                color: Color(0xFFB7791F),
                size: 20,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Review the photo request for ${request.courseCode}.',
                  style: const TextStyle(
                    color: _homeInk,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              const Icon(
                Icons.chevron_right_rounded,
                color: Color(0xFFB7791F),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _EmptyStateCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String message;

  const _EmptyStateCard({
    required this.icon,
    required this.title,
    required this.message,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 23),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0A0F172A),
            blurRadius: 14,
            offset: Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        children: [
          Icon(icon, color: _homeIndigo, size: 28),
          const SizedBox(height: 9),
          Text(
            title,
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: _homeInk,
              fontSize: 13,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 5),
          Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: _homeMuted,
              fontSize: 11,
              height: 1.45,
            ),
          ),
        ],
      ),
    );
  }
}

class _FilterOption extends StatelessWidget {
  final String title;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  const _FilterOption({
    required this.title,
    required this.icon,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: Icon(icon, color: selected ? _homeIndigo : _homeMuted),
      title: Text(
        title,
        style: TextStyle(
          color: _homeInk,
          fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
          fontSize: 14,
        ),
      ),
      trailing:
          selected ? const Icon(Icons.check_rounded, color: _homeIndigo) : null,
      onTap: onTap,
    );
  }
}
