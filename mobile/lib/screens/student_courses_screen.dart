import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../theme/app_design.dart';
import '../widgets/floating_pill_nav.dart';

class StudentCoursesScreen extends StatefulWidget {
  final String studentIndex;
  final String department;
  final String currentSemester;
  final String currentAcademicYear;
  final List<EnrolledClass> classes;
  final bool isLoading;
  final Future<void> Function() onRefresh;
  final ValueChanged<int> onTabChanged;
  final ValueChanged<EnrolledClass> onClassTap;
  final ValueChanged<EnrolledClass> onCheckInTap;

  const StudentCoursesScreen({
    super.key,
    required this.studentIndex,
    required this.department,
    required this.currentSemester,
    required this.currentAcademicYear,
    required this.classes,
    required this.isLoading,
    required this.onRefresh,
    required this.onTabChanged,
    required this.onClassTap,
    required this.onCheckInTap,
  });

  @override
  State<StudentCoursesScreen> createState() => _StudentCoursesScreenState();
}

class _StudentCoursesScreenState extends State<StudentCoursesScreen> {
  final _searchController = TextEditingController();
  String _query = '';
  String _statusFilter = 'All';
  String? _selectedProgramme;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<String> get _programmes {
    final values = <String>{};
    for (final c in widget.classes) {
      if (c.programme.trim().isNotEmpty) values.add(c.programme.trim());
    }
    return values.toList()..sort();
  }

  List<int> get _levels {
    final values = <int>{};
    for (final c in widget.classes) {
      values.add(c.level);
    }
    return values.toList()..sort();
  }

  List<EnrolledClass> get _filteredCourses {
    final q = _query.trim().toLowerCase();
    return widget.classes.where((c) {
      final matchesSearch = q.isEmpty ||
          c.courseCode.toLowerCase().contains(q) ||
          c.courseTitle.toLowerCase().contains(q) ||
          c.programme.toLowerCase().contains(q) ||
          c.lecturerName.toLowerCase().contains(q);
      if (!matchesSearch) return false;
      if (_selectedProgramme != null &&
          c.programme.trim() != _selectedProgramme) {
        return false;
      }
      if (_statusFilter == 'Live now') {
        return c.activeSession?.status == 'open';
      }
      if (_statusFilter == 'Scheduled') {
        return c.upcomingSessions.any((s) => !s.isCancelled) ||
            (c.scheduledSession != null && !c.scheduledSession!.isCancelled);
      }
      return true;
    }).toList();
  }

  String get _termDisplay {
    final parts = [
      if (widget.currentSemester.trim().isNotEmpty)
        widget.currentSemester.trim(),
      if (widget.currentAcademicYear.trim().isNotEmpty)
        widget.currentAcademicYear.trim(),
    ];
    return parts.isEmpty ? 'Current Academic Term' : parts.join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _filteredCourses;
    final openCount =
        widget.classes.where((c) => c.activeSession?.status == 'open').length;
    final scheduledCount = widget.classes.fold<int>(0, (sum, c) {
      final nonCancelled = c.upcomingSessions.where((s) => !s.isCancelled).length;
      if (nonCancelled > 0) return sum + nonCancelled;
      return sum + (c.scheduledSession != null && !c.scheduledSession!.isCancelled ? 1 : 0);
    });
    final programmes = _programmes;
    final levels = _levels;

    return Scaffold(
      backgroundColor: kAppBg,
      extendBody: true,
      body: SafeArea(
        bottom: false,
        child: widget.isLoading
            ? const Center(
                child: CircularProgressIndicator(color: kAppRoyalBlue),
              )
            : RefreshIndicator(
                color: kAppRoyalBlue,
                onRefresh: widget.onRefresh,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 118),
                  children: [
                    // Top Header
                    Row(
                      children: [
                        _CircleNavButton(
                          icon: Icons.chevron_left_rounded,
                          iconSize: 26,
                          onTap: () => widget.onTabChanged(0),
                        ),
                        const Expanded(
                          child: Text(
                            'My Courses & Programme',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 18,
                              color: kAppDeepNavy,
                              letterSpacing: -0.3,
                            ),
                          ),
                        ),
                        _CircleNavButton(
                          icon: Icons.refresh_rounded,
                          iconSize: 20,
                          onTap: widget.onRefresh,
                        ),
                      ],
                    ),

                    const SizedBox(height: 18),

                    // Programme & Academic Term Hero Card
                    Container(
                      clipBehavior: Clip.antiAlias,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: [Color(0xFF060E36), kAppDeepNavy, Color(0xFF1E3A8A)],
                        ),
                        borderRadius: BorderRadius.circular(28),
                        boxShadow: [
                          BoxShadow(
                            color: kAppDeepNavy.withValues(alpha: 0.24),
                            blurRadius: 26,
                            offset: const Offset(0, 12),
                          ),
                        ],
                      ),
                      child: Stack(
                        children: [
                          Positioned(
                            top: -36,
                            right: -28,
                            child: Container(
                              width: 130,
                              height: 130,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: Colors.white.withValues(alpha: 0.06),
                              ),
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.all(20),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Flexible(
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 11,
                                          vertical: 5,
                                        ),
                                        decoration: BoxDecoration(
                                          color: kAppRollcallOrange
                                              .withValues(alpha: 0.18),
                                          borderRadius:
                                              BorderRadius.circular(20),
                                          border: Border.all(
                                            color: kAppRollcallOrange
                                                .withValues(alpha: 0.35),
                                          ),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            const Icon(
                                              Icons.calendar_today_rounded,
                                              size: 12,
                                              color: kAppRollcallOrange,
                                            ),
                                            const SizedBox(width: 6),
                                            Flexible(
                                              child: Text(
                                                _termDisplay,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(
                                                  color: kAppRollcallOrange,
                                                  fontSize: 11.5,
                                                  fontWeight: FontWeight.w700,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 10,
                                        vertical: 5,
                                      ),
                                      decoration: BoxDecoration(
                                        color: Colors.white
                                            .withValues(alpha: 0.12),
                                        borderRadius: BorderRadius.circular(20),
                                      ),
                                      child: Text(
                                        widget.studentIndex,
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 16),
                                Text(
                                  programmes.isNotEmpty
                                      ? programmes.join(' · ')
                                      : (widget.department.isNotEmpty
                                          ? widget.department
                                          : 'Student Programme'),
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 21,
                                    fontWeight: FontWeight.w800,
                                    letterSpacing: -0.5,
                                    height: 1.2,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  [
                                    if (widget.department.isNotEmpty)
                                      widget.department,
                                    if (levels.isNotEmpty)
                                      'Level ${levels.join(', ')}',
                                  ].join(' · '),
                                  style: TextStyle(
                                    color: Colors.white.withValues(alpha: 0.78),
                                    fontSize: 13,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                                const SizedBox(height: 18),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 10,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.10),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                      color:
                                          Colors.white.withValues(alpha: 0.14),
                                    ),
                                  ),
                                  child: Row(
                                    children: [
                                      _HeroMetric(
                                        label: 'Courses',
                                        value: '${widget.classes.length}',
                                      ),
                                      _HeroDivider(),
                                      _HeroMetric(
                                        label: 'Live now',
                                        value: '$openCount',
                                        accent: openCount > 0
                                            ? const Color(0xFF34D399)
                                            : null,
                                      ),
                                      _HeroDivider(),
                                      _HeroMetric(
                                        label: 'Scheduled',
                                        value: '$scheduledCount',
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 18),

                    // Search Field
                    Container(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(24),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                        boxShadow: kCardShadow,
                      ),
                      child: TextField(
                        controller: _searchController,
                        onChanged: (value) => setState(() => _query = value),
                        decoration: InputDecoration(
                          hintText: 'Search course, programme, or lecturer...',
                          hintStyle: const TextStyle(
                            color: kAppTextMuted,
                            fontSize: 13.5,
                          ),
                          prefixIcon: const Padding(
                            padding: EdgeInsets.only(left: 16, right: 10),
                            child: Icon(
                              Icons.search_rounded,
                              color: kAppRoyalBlue,
                              size: 20,
                            ),
                          ),
                          prefixIconConstraints: const BoxConstraints(
                            minWidth: 46,
                            minHeight: 20,
                          ),
                          suffixIcon: _query.isNotEmpty
                              ? IconButton(
                                  icon: const Icon(
                                    Icons.close_rounded,
                                    size: 18,
                                    color: kAppTextMuted,
                                  ),
                                  onPressed: () {
                                    _searchController.clear();
                                    setState(() => _query = '');
                                  },
                                )
                              : null,
                          border: InputBorder.none,
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 14,
                          ),
                        ),
                      ),
                    ),

                    const SizedBox(height: 12),

                    // Status & Programme Filter Strip
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: [
                          for (final filter in const [
                            'All',
                            'Live now',
                            'Scheduled',
                          ])
                            _FilterChipPill(
                              label: filter,
                              selected: _statusFilter == filter,
                              onTap: () =>
                                  setState(() => _statusFilter = filter),
                            ),
                          if (programmes.length > 1)
                            for (final prog in programmes)
                              _FilterChipPill(
                                label: prog,
                                selected: _selectedProgramme == prog,
                                onTap: () => setState(() {
                                  _selectedProgramme =
                                      _selectedProgramme == prog ? null : prog;
                                }),
                              ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 16),

                    // Section Title
                    Row(
                      children: [
                        const Text(
                          'Enrolled Courses',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: kAppDeepNavy,
                          ),
                        ),
                        const Spacer(),
                        Text(
                          '${filtered.length} ${filtered.length == 1 ? 'course' : 'courses'}',
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: kAppTextMuted,
                          ),
                        ),
                      ],
                    ),

                    const SizedBox(height: 12),

                    if (filtered.isEmpty)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 24,
                          vertical: 34,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(24),
                          border: Border.all(color: const Color(0xFFE2E8F0)),
                          boxShadow: kCardShadow,
                        ),
                        child: Column(
                          children: [
                            Container(
                              width: 60,
                              height: 60,
                              decoration: const BoxDecoration(
                                color: Color(0xFFEFF6FF),
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(
                                Icons.menu_book_rounded,
                                size: 28,
                                color: kAppRoyalBlue,
                              ),
                            ),
                            const SizedBox(height: 14),
                            Text(
                              widget.classes.isEmpty
                                  ? 'No courses enrolled yet'
                                  : 'No matching courses',
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w800,
                                color: kAppDeepNavy,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              widget.classes.isEmpty
                                  ? 'Once your lecturer adds your index number to a course roster, your programme, courses, and lecturer details will appear here.'
                                  : 'Try clearing the filter or searching with a different course code or lecturer name.',
                              textAlign: TextAlign.center,
                              style: const TextStyle(
                                fontSize: 13,
                                color: kAppTextMuted,
                                height: 1.45,
                              ),
                            ),
                          ],
                        ),
                      )
                    else
                      ...filtered.map(
                        (course) => _RedesignedCourseCard(
                          course: course,
                          onTap: () => widget.onClassTap(course),
                          onCheckInTap: () => widget.onCheckInTap(course),
                        ),
                      ),
                  ],
                ),
              ),
      ),
      bottomNavigationBar: FloatingPillNav(
        currentIndex: 1,
        onTap: widget.onTabChanged,
      ),
    );
  }
}

class _CircleNavButton extends StatelessWidget {
  final IconData icon;
  final double iconSize;
  final VoidCallback onTap;

  const _CircleNavButton({
    required this.icon,
    required this.iconSize,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 44,
        height: 44,
        decoration: const BoxDecoration(
          color: kAppCardWhite,
          shape: BoxShape.circle,
          boxShadow: kCardShadow,
        ),
        child: Icon(icon, size: iconSize, color: kAppDeepNavy),
      ),
    );
  }
}

class _HeroMetric extends StatelessWidget {
  final String label;
  final String value;
  final Color? accent;

  const _HeroMetric({
    required this.label,
    required this.value,
    this.accent,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Text(
            value,
            style: TextStyle(
              color: accent ?? Colors.white,
              fontSize: 18,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            style: TextStyle(
              color: Colors.white.withValues(alpha: 0.72),
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

class _HeroDivider extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      width: 1,
      height: 26,
      color: Colors.white.withValues(alpha: 0.16),
    );
  }
}

class _FilterChipPill extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _FilterChipPill({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(
            color: selected ? kAppDeepNavy : Colors.white,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(
              color: selected ? kAppDeepNavy : const Color(0xFFE2E8F0),
            ),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: selected ? Colors.white : kAppTextMuted,
            ),
          ),
        ),
      ),
    );
  }
}

class _RedesignedCourseCard extends StatelessWidget {
  final EnrolledClass course;
  final VoidCallback onTap;
  final VoidCallback onCheckInTap;

  const _RedesignedCourseCard({
    required this.course,
    required this.onTap,
    required this.onCheckInTap,
  });

  String _formatSchedule(DateTime dt) {
    final local = dt.toLocal();
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
    final min = local.minute.toString().padLeft(2, '0');
    final suffix = local.hour < 12 ? 'AM' : 'PM';
    return '${days[local.weekday - 1]} ${local.day}/${local.month} · $hour:$min $suffix';
  }

  @override
  Widget build(BuildContext context) {
    final isOpen = course.activeSession?.status == 'open';
    final nonCancelledUpcoming = course.upcomingSessions
        .where((s) => !s.isCancelled && !s.isOpen)
        .toList();
    final cancelledUpcoming =
        course.upcomingSessions.where((s) => s.isCancelled).toList();
    final scheduled = nonCancelledUpcoming.isNotEmpty
        ? nonCancelledUpcoming.first
        : (course.scheduledSession != null &&
                !course.scheduledSession!.isCancelled
            ? course.scheduledSession
            : null);
    final recentCancelled = cancelledUpcoming.isNotEmpty
        ? cancelledUpcoming.first
        : (course.scheduledSession != null && course.scheduledSession!.isCancelled
            ? course.scheduledSession
            : null);
    final lecturer = course.lecturerName.trim().isNotEmpty
        ? course.lecturerName.trim()
        : 'Assigned Lecturer';
    final term = [
      if (course.semester.trim().isNotEmpty) course.semester.trim(),
      if (course.academicYear.trim().isNotEmpty) course.academicYear.trim(),
    ].join(' · ');
    final accentColor = isOpen
        ? const Color(0xFF059669)
        : recentCancelled != null && scheduled == null
            ? const Color(0xFFDC2626)
            : kAppRoyalBlue;

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color: isOpen ? const Color(0xFF34D399) : const Color(0xFFE2E8F0),
          width: isOpen ? 1.5 : 1,
        ),
        boxShadow: kCardShadow,
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          child: IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(width: 5, color: accentColor),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 5,
                              ),
                              decoration: BoxDecoration(
                                color: accentColor.withValues(alpha: 0.10),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Text(
                                course.courseCode,
                                style: TextStyle(
                                  color: accentColor,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 9,
                                vertical: 5,
                              ),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF8FAFC),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: const Color(0xFFE2E8F0),
                                ),
                              ),
                              child: Text(
                                'Level ${course.level}',
                                style: const TextStyle(
                                  color: kAppDeepNavy,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            const Spacer(),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 5,
                              ),
                              decoration: BoxDecoration(
                                color: isOpen
                                    ? const Color(0xFFECFDF5)
                                    : scheduled != null
                                        ? const Color(0xFFFEF3C7)
                                        : const Color(0xFFF1F5F9),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if (isOpen) ...[
                                    Container(
                                      width: 7,
                                      height: 7,
                                      decoration: const BoxDecoration(
                                        color: Color(0xFF059669),
                                        shape: BoxShape.circle,
                                      ),
                                    ),
                                    const SizedBox(width: 5),
                                  ],
                                  Text(
                                    isOpen
                                        ? 'Open now'
                                        : scheduled != null
                                            ? (nonCancelledUpcoming.length > 1
                                                ? '${nonCancelledUpcoming.length} scheduled'
                                                : 'Scheduled')
                                            : recentCancelled != null
                                                ? 'Lecture cancelled'
                                                : 'Active',
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                      color: isOpen
                                          ? const Color(0xFF047857)
                                          : scheduled != null
                                              ? const Color(0xFFB45309)
                                              : recentCancelled != null
                                                  ? const Color(0xFFB91C1C)
                                                  : kAppTextMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 11),
                        Text(
                          course.courseTitle,
                          style: const TextStyle(
                            fontSize: 17.5,
                            fontWeight: FontWeight.w800,
                            color: kAppDeepNavy,
                            letterSpacing: -0.35,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF8FAFC),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: const Color(0xFFE2E8F0),
                            ),
                          ),
                          child: Column(
                            children: [
                              if (course.programme.trim().isNotEmpty) ...[
                                _CourseDetailRow(
                                  icon: Icons.school_outlined,
                                  label: 'Programme',
                                  value: course.programme.trim(),
                                ),
                                const SizedBox(height: 7),
                              ],
                              _CourseDetailRow(
                                icon: Icons.person_outline_rounded,
                                label: 'Lecturer',
                                value: lecturer,
                              ),
                              if (term.isNotEmpty) ...[
                                const SizedBox(height: 7),
                                _CourseDetailRow(
                                  icon: Icons.date_range_outlined,
                                  label: 'Term',
                                  value: term,
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                        if (recentCancelled != null) ...[
                          Container(
                            width: double.infinity,
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 11,
                              vertical: 8,
                            ),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFEF2F2),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: const Color(0xFFFECACA),
                              ),
                            ),
                            child: Text(
                              'Cancelled: ${recentCancelled.topic}'
                              '${(recentCancelled.cancelReason?.trim().isNotEmpty ?? false) ? ' · ${recentCancelled.cancelReason!.trim()}' : ''}',
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFFB91C1C),
                              ),
                            ),
                          ),
                        ],
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                isOpen
                                    ? 'Room: ${course.activeSession!.venue}'
                                    : scheduled != null
                                        ? 'Next: ${_formatSchedule(scheduled.startsAt)} · ${scheduled.venue}'
                                        : (course.department.isNotEmpty
                                            ? course.department
                                            : 'Course active'),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: kAppTextMuted,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            if (isOpen)
                              ElevatedButton.icon(
                                onPressed: onCheckInTap,
                                icon: const Icon(
                                  Icons.qr_code_scanner_rounded,
                                  size: 15,
                                ),
                                label: const Text('Check in'),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: kAppRoyalBlue,
                                  foregroundColor: Colors.white,
                                  elevation: 0,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 14,
                                    vertical: 9,
                                  ),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  textStyle: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              )
                            else
                              const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    'View details',
                                    style: TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w700,
                                      color: kAppRoyalBlue,
                                    ),
                                  ),
                                  SizedBox(width: 2),
                                  Icon(
                                    Icons.chevron_right_rounded,
                                    size: 18,
                                    color: kAppRoyalBlue,
                                  ),
                                ],
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _CourseDetailRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;

  const _CourseDetailRow({
    required this.icon,
    required this.label,
    required this.value,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 15, color: kAppRoyalBlue),
        const SizedBox(width: 8),
        Text(
          '$label:',
          style: const TextStyle(
            fontSize: 12,
            color: kAppTextMuted,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 12.5,
              color: kAppDeepNavy,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ],
    );
  }
}
