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
      final nonCancelled =
          c.upcomingSessions.where((s) => !s.isCancelled).length;
      if (nonCancelled > 0) return sum + nonCancelled;
      return sum +
          (c.scheduledSession != null && !c.scheduledSession!.isCancelled
              ? 1
              : 0);
    });
    final programmes = _programmes;
    final levels = _levels;

    return Scaffold(
      backgroundColor: const Color(0xFFF4F6FB),
      extendBody: true,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            // Pinned Header Bar matching Profile & History
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 10),
              child: Row(
                children: [
                  _CircleNavButton(
                    icon: Icons.chevron_left_rounded,
                    iconSize: 24,
                    onTap: () => widget.onTabChanged(0),
                  ),
                  const Expanded(
                    child: Text(
                      'My Courses & Programme',
                      textAlign: TextAlign.center,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 17.5,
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
            ),

            Expanded(
              child: widget.isLoading
                  ? const Center(
                      child: CircularProgressIndicator(color: kAppRoyalBlue),
                    )
                  : RefreshIndicator(
                      color: kAppRoyalBlue,
                      onRefresh: widget.onRefresh,
                      child: ListView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.fromLTRB(20, 8, 20, 120),
                        children: [
                          // Clean Native White Programme Card (matching Profile)
                          Container(
                            padding: const EdgeInsets.all(20),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(26),
                              boxShadow: const [
                                BoxShadow(
                                  color: Color(0x0B0F172A),
                                  blurRadius: 22,
                                  offset: Offset(0, 8),
                                ),
                              ],
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Container(
                                      width: 50,
                                      height: 50,
                                      decoration: BoxDecoration(
                                        gradient: const LinearGradient(
                                          begin: Alignment.topLeft,
                                          end: Alignment.bottomRight,
                                          colors: [
                                            kAppRoyalBlue,
                                            kAppDeepNavy,
                                          ],
                                        ),
                                        borderRadius:
                                            BorderRadius.circular(16),
                                      ),
                                      child: const Icon(
                                        Icons.school_rounded,
                                        color: Colors.white,
                                        size: 24,
                                      ),
                                    ),
                                    const SizedBox(width: 14),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            programmes.isNotEmpty
                                                ? programmes.join(' · ')
                                                : (widget.department.isNotEmpty
                                                    ? widget.department
                                                    : 'Student Programme'),
                                            style: const TextStyle(
                                              color: kAppDeepNavy,
                                              fontSize: 18.5,
                                              fontWeight: FontWeight.w800,
                                              letterSpacing: -0.4,
                                              height: 1.2,
                                            ),
                                          ),
                                          const SizedBox(height: 4),
                                          Text(
                                            [
                                              if (widget.department.isNotEmpty)
                                                widget.department,
                                              if (levels.isNotEmpty)
                                                'Level ${levels.join(', ')}',
                                            ].join(' · '),
                                            style: const TextStyle(
                                              color: kAppTextMuted,
                                              fontSize: 13,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 14),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 6,
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 11,
                                        vertical: 5,
                                      ),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFEEF2FF),
                                        borderRadius:
                                            BorderRadius.circular(14),
                                      ),
                                      child: Text(
                                        _termDisplay,
                                        style: const TextStyle(
                                          color: kAppRoyalBlue,
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 11,
                                        vertical: 5,
                                      ),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFF4F6FB),
                                        borderRadius:
                                            BorderRadius.circular(14),
                                      ),
                                      child: Text(
                                        'Index ${widget.studentIndex}',
                                        style: const TextStyle(
                                          color: kAppDeepNavy,
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),

                          const SizedBox(height: 12),

                          // Native 3-Tile Quick Summary Row
                          Row(
                            children: [
                              _CourseStatTile(
                                label: 'Courses',
                                value: '${widget.classes.length}',
                                color: kAppRoyalBlue,
                                bgTint: const Color(0xFFEEF2FF),
                                icon: Icons.menu_book_rounded,
                              ),
                              const SizedBox(width: 10),
                              _CourseStatTile(
                                label: 'Live now',
                                value: '$openCount',
                                color: openCount > 0
                                    ? const Color(0xFF059669)
                                    : kAppTextMuted,
                                bgTint: openCount > 0
                                    ? const Color(0xFFECFDF5)
                                    : const Color(0xFFF1F5F9),
                                icon: Icons.radio_button_checked_rounded,
                              ),
                              const SizedBox(width: 10),
                              _CourseStatTile(
                                label: 'Scheduled',
                                value: '$scheduledCount',
                                color: const Color(0xFFD97706),
                                bgTint: const Color(0xFFFFF7ED),
                                icon: Icons.event_available_rounded,
                              ),
                            ],
                          ),

                    const SizedBox(height: 18),

                    // Borderless Search Field
                    Container(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(20),
                        boxShadow: const [
                          BoxShadow(
                            color: Color(0x0B0F172A),
                            blurRadius: 18,
                            offset: Offset(0, 6),
                          ),
                        ],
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
                            vertical: 15,
                          ),
                        ),
                      ),
                    ),

                    const SizedBox(height: 14),

                    // Borderless Status & Programme Filter Strip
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

                    const SizedBox(height: 20),

                    // Section Title
                    Row(
                      children: [
                        const Expanded(
                          child: Text(
                            'Enrolled Courses',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 17.5,
                              fontWeight: FontWeight.w800,
                              color: kAppDeepNavy,
                              letterSpacing: -0.3,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Text(
                            '${filtered.length} ${filtered.length == 1 ? 'course' : 'courses'}',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: kAppTextMuted,
                            ),
                          ),
                        ),
                      ],
                    ),

                    const SizedBox(height: 14),

                    if (filtered.isEmpty)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 24,
                          vertical: 36,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(24),
                          boxShadow: const [
                            BoxShadow(
                              color: Color(0x0B0F172A),
                              blurRadius: 20,
                              offset: Offset(0, 8),
                            ),
                          ],
                        ),
                        child: Column(
                          children: [
                            Container(
                              width: 60,
                              height: 60,
                              decoration: const BoxDecoration(
                                color: Color(0xFFEEF2FF),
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
          ],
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
          color: Colors.white,
          shape: BoxShape.circle,
          boxShadow: [
            BoxShadow(
              color: Color(0x0C0F172A),
              blurRadius: 14,
              offset: Offset(0, 4),
            ),
          ],
        ),
        child: Icon(icon, size: iconSize, color: kAppDeepNavy),
      ),
    );
  }
}

class _CourseStatTile extends StatelessWidget {
  final String label;
  final String value;
  final Color color;
  final Color bgTint;
  final IconData icon;

  const _CourseStatTile({
    required this.label,
    required this.value,
    required this.color,
    required this.bgTint,
    required this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 13),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          boxShadow: const [
            BoxShadow(
              color: Color(0x0A0F172A),
              blurRadius: 16,
              offset: Offset(0, 5),
            ),
          ],
        ),
        child: Column(
          children: [
            Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                color: bgTint,
                borderRadius: BorderRadius.circular(11),
              ),
              child: Icon(icon, color: color, size: 17),
            ),
            const SizedBox(height: 8),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: kAppDeepNavy,
                fontSize: 18,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: kAppTextMuted,
                fontSize: 11,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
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
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
          decoration: BoxDecoration(
            color: selected ? kAppDeepNavy : Colors.white,
            borderRadius: BorderRadius.circular(22),
            boxShadow: selected
                ? [
                    BoxShadow(
                      color: kAppDeepNavy.withValues(alpha: 0.18),
                      blurRadius: 12,
                      offset: const Offset(0, 4),
                    ),
                  ]
                : const [
                    BoxShadow(
                      color: Color(0x080F172A),
                      blurRadius: 10,
                      offset: Offset(0, 3),
                    ),
                  ],
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 12.5,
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
        : (course.scheduledSession != null &&
                course.scheduledSession!.isCancelled
            ? course.scheduledSession
            : null);
    final lecturer = course.lecturerName.trim().isNotEmpty
        ? course.lecturerName.trim()
        : 'Assigned Lecturer';
    final term = [
      if (course.semester.trim().isNotEmpty) course.semester.trim(),
      if (course.academicYear.trim().isNotEmpty) course.academicYear.trim(),
    ].join(' · ');

    final Color statusBg = isOpen
        ? const Color(0xFFECFDF5)
        : scheduled != null
            ? const Color(0xFFFEF3C7)
            : recentCancelled != null
                ? const Color(0xFFFEE2E2)
                : const Color(0xFFF1F5F9);
    final Color statusText = isOpen
        ? const Color(0xFF047857)
        : scheduled != null
            ? const Color(0xFFB45309)
            : recentCancelled != null
                ? const Color(0xFFB91C1C)
                : kAppTextMuted;
    final String statusLabel = isOpen
        ? 'Open now'
        : scheduled != null
            ? (nonCancelledUpcoming.length > 1
                ? '${nonCancelledUpcoming.length} scheduled'
                : 'Scheduled')
            : recentCancelled != null
                ? 'Lecture cancelled'
                : 'Enrolled';

    final Color avatarBg = isOpen
        ? const Color(0xFFECFDF5)
        : recentCancelled != null && scheduled == null
            ? const Color(0xFFFEE2E2)
            : const Color(0xFFEEF2FF);
    final Color avatarIconColor = isOpen
        ? const Color(0xFF059669)
        : recentCancelled != null && scheduled == null
            ? const Color(0xFFDC2626)
            : kAppRoyalBlue;

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0D0F172A),
            blurRadius: 22,
            offset: Offset(0, 8),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(24),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(24),
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Top Row: Course Icon + Code/Level + Status Badge
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 46,
                      height: 46,
                      decoration: BoxDecoration(
                        color: avatarBg,
                        borderRadius: BorderRadius.circular(15),
                      ),
                      child: Icon(
                        isOpen
                            ? Icons.radio_button_checked_rounded
                            : Icons.menu_book_rounded,
                        color: avatarIconColor,
                        size: 22,
                      ),
                    ),
                    const SizedBox(width: 13),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Flexible(
                                child: Text(
                                  course.courseCode,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: kAppRoyalBlue,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    letterSpacing: 0.4,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                              Flexible(
                                child: Text(
                                  '· Level ${course.level}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: kAppTextMuted,
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 3),
                          Text(
                            course.courseTitle,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w800,
                              color: kAppDeepNavy,
                              letterSpacing: -0.35,
                              height: 1.2,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: statusBg,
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
                            statusLabel,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: statusText,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),

                const SizedBox(height: 14),

                // Borderless Soft Info Block
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 12,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF6F8FC),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Column(
                    children: [
                      if (course.programme.trim().isNotEmpty) ...[
                        _CourseDetailRow(
                          icon: Icons.school_outlined,
                          label: 'Programme',
                          value: course.programme.trim(),
                        ),
                        const SizedBox(height: 8),
                      ],
                      _CourseDetailRow(
                        icon: Icons.person_outline_rounded,
                        label: 'Lecturer',
                        value: lecturer,
                      ),
                      if (term.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        _CourseDetailRow(
                          icon: Icons.calendar_today_outlined,
                          label: 'Term',
                          value: term,
                        ),
                      ],
                    ],
                  ),
                ),

                if (recentCancelled != null) ...[
                  const SizedBox(height: 10),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 9,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFF1F2),
                      borderRadius: BorderRadius.circular(14),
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

                const SizedBox(height: 14),

                // Footer Schedule + Action
                Row(
                  children: [
                    Icon(
                      isOpen
                          ? Icons.location_on_outlined
                          : Icons.schedule_rounded,
                      size: 15,
                      color: kAppTextMuted,
                    ),
                    const SizedBox(width: 5),
                    Expanded(
                      child: Text(
                        isOpen
                            ? 'Room: ${course.activeSession!.venue}'
                            : scheduled != null
                                ? 'Next: ${_formatSchedule(scheduled.startsAt)} · ${scheduled.venue}'
                                : (course.department.isNotEmpty
                                    ? course.department
                                    : 'Active semester course'),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          color: kAppTextMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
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
                            horizontal: 15,
                            vertical: 10,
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
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 7,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEEF2FF),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'View course',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: kAppRoyalBlue,
                              ),
                            ),
                            SizedBox(width: 3),
                            Icon(
                              Icons.arrow_forward_rounded,
                              size: 14,
                              color: kAppRoyalBlue,
                            ),
                          ],
                        ),
                      ),
                  ],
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
          label,
          style: const TextStyle(
            fontSize: 12,
            color: kAppTextMuted,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            value,
            textAlign: TextAlign.right,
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
