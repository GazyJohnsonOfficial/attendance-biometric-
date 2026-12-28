import 'dart:async';
import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import '../widgets/floating_pill_nav.dart';

class S9HistoryScreen extends StatefulWidget {
  final ApiService api;
  final String studentIndex;
  final Function(int) onTabChanged;

  const S9HistoryScreen({
    super.key,
    required this.api,
    required this.studentIndex,
    required this.onTabChanged,
  });

  @override
  State<S9HistoryScreen> createState() => _S9HistoryScreenState();
}

class _S9HistoryScreenState extends State<S9HistoryScreen>
    with WidgetsBindingObserver {
  int _totalSessions = 0;
  int _attendedCount = 0;
  int _percentage = 0;
  String _currentSemester = '';
  String _currentAcademicYear = '';
  List<AttendanceHistoryRecord> _records = [];
  List<HistoryCourseRecord> _enrolledCourses = [];

  // Read-only Archive & Calendar Filters
  int? _selectedLevel;
  String? _selectedAcademicYear;
  String? _selectedSemester;
  String? _selectedProgramme;
  String? _selectedCourseCode;
  String _statusFilter = 'all';
  DateTime _calendarMonth = DateTime(DateTime.now().year, DateTime.now().month);
  DateTime? _selectedCalendarDate;
  bool _calendarExpanded = false;

  bool _isLoading = true;
  String? _loadError;
  Timer? _refreshTimer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadHistory();
    _refreshTimer = Timer.periodic(
      const Duration(seconds: 30),
      (_) => _loadHistory(showLoading: false),
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _refreshTimer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _loadHistory(showLoading: false);
    }
  }

  Future<void> _loadHistory({bool showLoading = true}) async {
    if (showLoading) {
      setState(() {
        _isLoading = true;
        _loadError = null;
      });
    }
    try {
      final data = await widget.api.getAttendanceHistory();
      final rawList = data['records'] as List? ?? [];
      final records = rawList
          .map((r) =>
              AttendanceHistoryRecord.fromJson(Map<String, dynamic>.from(r)))
          .toList();

      final rawCourses = data['enrolledCourses'] as List? ?? [];
      List<HistoryCourseRecord> courses = rawCourses
          .map((c) =>
              HistoryCourseRecord.fromJson(Map<String, dynamic>.from(c)))
          .toList();

      // Fallback if server only returns records without enrolledCourses
      if (courses.isEmpty && records.isNotEmpty) {
        final grouped = <String, List<AttendanceHistoryRecord>>{};
        for (final rec in records) {
          final key =
              '${rec.courseCode}|${rec.academicYear}|${rec.semester}|${rec.level}';
          grouped.putIfAbsent(key, () => []).add(rec);
        }
        courses = grouped.values.map((items) {
          final first = items.first;
          final present = items.where((r) => r.status == 'present').length;
          final late = items.where((r) => r.status == 'late').length;
          final absent = items.where((r) => r.status == 'absent').length;
          final excused = items.where((r) => r.status == 'excused').length;
          final review = items.length - present - late - absent - excused;
          final attended = present + late;
          return HistoryCourseRecord(
            classId: first.classId,
            courseCode: first.courseCode,
            courseTitle: first.courseTitle,
            department: first.department,
            programme: first.programme,
            level: first.level,
            semester: first.semester,
            academicYear: first.academicYear,
            archived: first.archived,
            lecturerName: first.lecturerName,
            totalSessions: items.length,
            attendedCount: attended,
            presentCount: present,
            lateCount: late,
            absentCount: absent,
            excusedCount: excused,
            reviewCount: review,
            percentage:
                items.isNotEmpty ? ((attended / items.length) * 100).round() : 0,
          );
        }).toList();
      }

      final total = (data['totalSessions'] ?? records.length) as int;
      final attended = data['attendedCount'] ??
          records
              .where((r) => r.status == 'present' || r.status == 'late')
              .length;
      final attendedInt =
          attended is int ? attended : (attended as num).round();
      final pct = total > 0 ? ((attendedInt / total) * 100).round() : 0;

      if (!mounted) return;
      setState(() {
        _records = records;
        _enrolledCourses = courses;
        _totalSessions = total;
        _attendedCount = attendedInt;
        _percentage = pct;
        _currentSemester = (data['currentSemester'] ?? '') as String;
        _currentAcademicYear = (data['currentAcademicYear'] ?? '') as String;
        if (showLoading) _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      if (!showLoading) {
        debugPrint('Background attendance history refresh failed: $e');
        return;
      }
      setState(() {
        _isLoading = false;
        _loadError = e.toString().replaceAll('Exception: ', '');
      });
    }
  }

  List<int> get _availableLevels {
    final levels = <int>{};
    for (final c in _enrolledCourses) {
      levels.add(c.level);
    }
    for (final r in _records) {
      levels.add(r.level);
    }
    return levels.toList()..sort();
  }

  List<String> get _availableYears {
    final years = <String>{};
    for (final c in _enrolledCourses) {
      if (c.academicYear.trim().isNotEmpty) years.add(c.academicYear.trim());
    }
    for (final r in _records) {
      if (r.academicYear.trim().isNotEmpty) years.add(r.academicYear.trim());
    }
    return years.toList()..sort((a, b) => b.compareTo(a));
  }

  List<String> get _availableSemesters {
    final sems = <String>{};
    for (final c in _enrolledCourses) {
      if (c.semester.trim().isNotEmpty) sems.add(c.semester.trim());
    }
    for (final r in _records) {
      if (r.semester.trim().isNotEmpty) sems.add(r.semester.trim());
    }
    return sems.toList()..sort();
  }

  List<String> get _availableProgrammes {
    final progs = <String>{};
    for (final c in _enrolledCourses) {
      if (c.programme.trim().isNotEmpty) progs.add(c.programme.trim());
    }
    for (final r in _records) {
      if (r.programme.trim().isNotEmpty) progs.add(r.programme.trim());
    }
    return progs.toList()..sort();
  }

  List<int> get _calendarYears {
    final nowYear = DateTime.now().year;
    final years = <int>{nowYear - 4, nowYear - 3, nowYear - 2, nowYear - 1, nowYear, nowYear + 1};
    for (final r in _records) {
      years.add(r.date.toLocal().year);
    }
    return years.toList()..sort((a, b) => b.compareTo(a));
  }

  List<HistoryCourseRecord> get _filteredCourses {
    return _enrolledCourses.where((c) {
      if (_selectedLevel != null && c.level != _selectedLevel) return false;
      if (_selectedAcademicYear != null &&
          c.academicYear.trim() != _selectedAcademicYear) {
        return false;
      }
      if (_selectedSemester != null &&
          c.semester.trim() != _selectedSemester) {
        return false;
      }
      if (_selectedProgramme != null &&
          c.programme.trim() != _selectedProgramme) {
        return false;
      }
      return true;
    }).toList();
  }

  List<AttendanceHistoryRecord> get _filteredRecords {
    return _records.where((record) {
      if (_selectedLevel != null && record.level != _selectedLevel) {
        return false;
      }
      if (_selectedAcademicYear != null &&
          record.academicYear.trim() != _selectedAcademicYear) {
        return false;
      }
      if (_selectedSemester != null &&
          record.semester.trim() != _selectedSemester) {
        return false;
      }
      if (_selectedProgramme != null &&
          record.programme.trim() != _selectedProgramme) {
        return false;
      }
      if (_selectedCourseCode != null &&
          record.courseCode != _selectedCourseCode) {
        return false;
      }
      if (_selectedCalendarDate != null) {
        final d = record.date.toLocal();
        final sel = _selectedCalendarDate!;
        if (d.year != sel.year || d.month != sel.month || d.day != sel.day) {
          return false;
        }
      }
      if (_statusFilter != 'all') {
        if (_statusFilter == 'review') {
          if (record.status == 'present' ||
              record.status == 'late' ||
              record.status == 'absent' ||
              record.status == 'excused') {
            return false;
          }
        } else if (record.status != _statusFilter) {
          return false;
        }
      }
      return true;
    }).toList();
  }

  String _formatDate(DateTime d) {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec'
    ];
    final local = d.toLocal();
    return '${days[local.weekday - 1]}, ${local.day} ${months[local.month - 1]} ${local.year}';
  }

  String _formatTime(DateTime d) {
    final local = d.toLocal();
    final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
    final minute = local.minute.toString().padLeft(2, '0');
    return '$hour:$minute ${local.hour < 12 ? 'AM' : 'PM'}';
  }

  String _monthName(int month) {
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
    return months[(month - 1).clamp(0, 11)];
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

  void _toggleStatusFilter(String key) {
    setState(() {
      _statusFilter = _statusFilter == key ? 'all' : key;
    });
  }

  void _clearAllFilters() {
    setState(() {
      _selectedLevel = null;
      _selectedAcademicYear = null;
      _selectedSemester = null;
      _selectedProgramme = null;
      _selectedCourseCode = null;
      _selectedCalendarDate = null;
      _statusFilter = 'all';
    });
  }

  @override
  Widget build(BuildContext context) {
    final filteredCourses = _filteredCourses;
    final filteredRecords = _filteredRecords;

    // Overall statistics (reflects selected academic archive scope when filtered, or lifetime overall)
    final scopeRecords = _records.where((record) {
      if (_selectedLevel != null && record.level != _selectedLevel) return false;
      if (_selectedAcademicYear != null &&
          record.academicYear.trim() != _selectedAcademicYear) {
        return false;
      }
      if (_selectedSemester != null &&
          record.semester.trim() != _selectedSemester) {
        return false;
      }
      if (_selectedProgramme != null &&
          record.programme.trim() != _selectedProgramme) {
        return false;
      }
      if (_selectedCourseCode != null &&
          record.courseCode != _selectedCourseCode) {
        return false;
      }
      return true;
    }).toList();

    final hasAcademicScope = _selectedLevel != null ||
        _selectedAcademicYear != null ||
        _selectedSemester != null ||
        _selectedProgramme != null ||
        _selectedCourseCode != null;

    final int statTotal =
        hasAcademicScope ? scopeRecords.length : _totalSessions;
    final int statAttended = hasAcademicScope
        ? scopeRecords
            .where((r) => r.status == 'present' || r.status == 'late')
            .length
        : _attendedCount;
    final int statRate = hasAcademicScope
        ? (statTotal > 0 ? ((statAttended / statTotal) * 100).round() : 0)
        : _percentage;

    final presentCount =
        scopeRecords.where((r) => r.status == 'present').length;
    final lateCount = scopeRecords.where((r) => r.status == 'late').length;
    final absentCount = scopeRecords.where((r) => r.status == 'absent').length;
    final excusedCount =
        scopeRecords.where((r) => r.status == 'excused').length;
    final reviewCount = scopeRecords.length -
        presentCount -
        lateCount -
        absentCount -
        excusedCount;

    final levels = _availableLevels;
    final years = _availableYears;
    final semesters = _availableSemesters;
    final programmes = _availableProgrammes;

    final semesterFormatted = _formatSemesterTitle(_currentSemester);
    final termParts = [
      if (semesterFormatted.isNotEmpty) semesterFormatted,
      if (_currentAcademicYear.trim().isNotEmpty) _currentAcademicYear.trim(),
    ];
    final heroContextLabel = hasAcademicScope
        ? [
            if (_selectedLevel != null) 'Level $_selectedLevel',
            if (_selectedAcademicYear != null) _selectedAcademicYear!,
            if (_selectedSemester != null)
              _formatSemesterTitle(_selectedSemester!),
            if (_selectedCourseCode != null) _selectedCourseCode!,
          ].join(' · ')
        : (termParts.isNotEmpty
            ? termParts.join(' · ')
            : 'Academic Archive');

    final hasAnyFilter = hasAcademicScope ||
        _statusFilter != 'all' ||
        _selectedCalendarDate != null;

    return Scaffold(
      backgroundColor: const Color(0xFFF4F6FB),
      extendBody: true,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            // Pinned Header Bar
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 10),
              child: Row(
                children: [
                  _HistoryCircleBtn(
                    icon: Icons.chevron_left_rounded,
                    iconSize: 24,
                    onTap: () => widget.onTabChanged(0),
                  ),
                  const Expanded(
                    child: Text(
                      'Attendance History',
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
                  _HistoryCircleBtn(
                    icon: Icons.refresh_rounded,
                    iconSize: 20,
                    onTap: _loadHistory,
                  ),
                ],
              ),
            ),

            Expanded(
              child: _isLoading
                  ? const Center(
                      child: CircularProgressIndicator(color: kAppRoyalBlue),
                    )
                  : _loadError != null
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(20),
                            child: AppErrorState(
                              title: 'Attendance history could not load',
                              message: _loadError!,
                              actionLabel: 'Try Again',
                              onAction: () => _loadHistory(),
                            ),
                          ),
                        )
                      : RefreshIndicator(
                          color: kAppRoyalBlue,
                          onRefresh: _loadHistory,
                          child: ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.fromLTRB(20, 6, 20, 120),
                            children: [
                              // Borderless Deep Navy Analytics Hero Card (Zero Threshold Badge)
                              Container(
                                clipBehavior: Clip.antiAlias,
                                decoration: BoxDecoration(
                                  gradient: const LinearGradient(
                                    begin: Alignment.topLeft,
                                    end: Alignment.bottomRight,
                                    colors: [
                                      Color(0xFF0A1445),
                                      kAppDeepNavy,
                                      Color(0xFF1D3B8B),
                                    ],
                                  ),
                                  borderRadius: BorderRadius.circular(28),
                                  boxShadow: [
                                    BoxShadow(
                                      color:
                                          kAppDeepNavy.withValues(alpha: 0.22),
                                      blurRadius: 28,
                                      offset: const Offset(0, 14),
                                    ),
                                  ],
                                ),
                                child: Stack(
                                  children: [
                                    Positioned(
                                      top: -40,
                                      right: -28,
                                      child: Container(
                                        width: 140,
                                        height: 140,
                                        decoration: BoxDecoration(
                                          shape: BoxShape.circle,
                                          color: Colors.white
                                              .withValues(alpha: 0.06),
                                        ),
                                      ),
                                    ),
                                    Positioned(
                                      bottom: -50,
                                      left: -25,
                                      child: Container(
                                        width: 120,
                                        height: 120,
                                        decoration: BoxDecoration(
                                          shape: BoxShape.circle,
                                          color: kAppRollcallOrange
                                              .withValues(alpha: 0.08),
                                        ),
                                      ),
                                    ),
                                    Padding(
                                      padding: const EdgeInsets.all(22),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            children: [
                                              Expanded(
                                                child: Container(
                                                  padding: const EdgeInsets
                                                      .symmetric(
                                                    horizontal: 12,
                                                    vertical: 6,
                                                  ),
                                                  decoration: BoxDecoration(
                                                    color: Colors.white
                                                        .withValues(
                                                            alpha: 0.13),
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            20),
                                                  ),
                                                  child: Row(
                                                    mainAxisSize:
                                                        MainAxisSize.min,
                                                    children: [
                                                      Container(
                                                        width: 6,
                                                        height: 6,
                                                        decoration:
                                                            const BoxDecoration(
                                                          color:
                                                              kAppRollcallOrange,
                                                          shape:
                                                              BoxShape.circle,
                                                        ),
                                                      ),
                                                      const SizedBox(width: 7),
                                                      Flexible(
                                                        child: Text(
                                                          heroContextLabel,
                                                          maxLines: 1,
                                                          overflow: TextOverflow
                                                              .ellipsis,
                                                          style:
                                                              const TextStyle(
                                                            color: Colors.white,
                                                            fontSize: 11.5,
                                                            fontWeight:
                                                                FontWeight.w700,
                                                          ),
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                              ),
                                              const SizedBox(width: 8),
                                              Container(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                  horizontal: 11,
                                                  vertical: 6,
                                                ),
                                                decoration: BoxDecoration(
                                                  color: Colors.white
                                                      .withValues(alpha: 0.13),
                                                  borderRadius:
                                                      BorderRadius.circular(20),
                                                ),
                                                child: Text(
                                                  '${_enrolledCourses.length} ${_enrolledCourses.length == 1 ? 'Course' : 'Courses'}',
                                                  style: const TextStyle(
                                                    color: Colors.white,
                                                    fontSize: 11,
                                                    fontWeight: FontWeight.w700,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 20),
                                          Row(
                                            children: [
                                              SizedBox(
                                                width: 92,
                                                height: 92,
                                                child: Stack(
                                                  alignment: Alignment.center,
                                                  children: [
                                                    SizedBox(
                                                      width: 88,
                                                      height: 88,
                                                      child:
                                                          CircularProgressIndicator(
                                                        value: (statRate / 100)
                                                            .clamp(0.0, 1.0),
                                                        strokeWidth: 8,
                                                        backgroundColor: Colors
                                                            .white
                                                            .withValues(
                                                                alpha: 0.14),
                                                        valueColor:
                                                            const AlwaysStoppedAnimation<
                                                                Color>(
                                                          kAppRollcallOrange,
                                                        ),
                                                        strokeCap:
                                                            StrokeCap.round,
                                                      ),
                                                    ),
                                                    Column(
                                                      mainAxisSize:
                                                          MainAxisSize.min,
                                                      children: [
                                                        Text(
                                                          statTotal == 0
                                                              ? '—'
                                                              : '$statRate%',
                                                          style:
                                                              const TextStyle(
                                                            color: Colors.white,
                                                            fontSize: 21,
                                                            fontWeight:
                                                                FontWeight.w800,
                                                            height: 1.0,
                                                          ),
                                                        ),
                                                        const SizedBox(
                                                            height: 3),
                                                        Text(
                                                          statTotal == 0
                                                              ? 'Archive'
                                                              : 'Overall',
                                                          style: TextStyle(
                                                            color: Colors.white
                                                                .withValues(
                                                                    alpha:
                                                                        0.68),
                                                            fontSize: 10,
                                                            fontWeight:
                                                                FontWeight.w600,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(width: 18),
                                              Expanded(
                                                child: Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      statTotal == 0
                                                          ? 'No classes recorded yet'
                                                          : '$statAttended of $statTotal attended',
                                                      style: const TextStyle(
                                                        color: Colors.white,
                                                        fontSize: 18.5,
                                                        fontWeight:
                                                            FontWeight.w800,
                                                        letterSpacing: -0.3,
                                                      ),
                                                    ),
                                                    const SizedBox(height: 4),
                                                    Text(
                                                      'Student Index ${widget.studentIndex}',
                                                      style: TextStyle(
                                                        color: Colors.white
                                                            .withValues(
                                                                alpha: 0.76),
                                                        fontSize: 12.5,
                                                        fontWeight:
                                                            FontWeight.w600,
                                                      ),
                                                    ),
                                                    const SizedBox(height: 14),
                                                    _SimpleProgressBar(
                                                      percentage: statRate,
                                                      barColor:
                                                          kAppRollcallOrange,
                                                      trackColor: Colors.white
                                                          .withValues(
                                                              alpha: 0.16),
                                                    ),
                                                    const SizedBox(height: 6),
                                                    Text(
                                                      'Overall attendance statistics across recorded lectures',
                                                      style: TextStyle(
                                                        color: Colors.white
                                                            .withValues(
                                                                alpha: 0.68),
                                                        fontSize: 10.5,
                                                        fontWeight:
                                                            FontWeight.w500,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),

                              const SizedBox(height: 16),

                              // Borderless Status Analytics Strip
                              Row(
                                children: [
                                  _StatusStatPill(
                                    label: 'Present',
                                    value: '$presentCount',
                                    color: const Color(0xFF059669),
                                    bgTint: const Color(0xFFECFDF5),
                                    selected: _statusFilter == 'present',
                                    onTap: () => _toggleStatusFilter('present'),
                                  ),
                                  const SizedBox(width: 8),
                                  _StatusStatPill(
                                    label: 'Late',
                                    value: '$lateCount',
                                    color: const Color(0xFFD97706),
                                    bgTint: const Color(0xFFFEF3C7),
                                    selected: _statusFilter == 'late',
                                    onTap: () => _toggleStatusFilter('late'),
                                  ),
                                  const SizedBox(width: 8),
                                  _StatusStatPill(
                                    label: 'Review',
                                    value: '$reviewCount',
                                    color: kAppRoyalBlue,
                                    bgTint: const Color(0xFFEEF2FF),
                                    selected: _statusFilter == 'review',
                                    onTap: () => _toggleStatusFilter('review'),
                                  ),
                                  const SizedBox(width: 8),
                                  _StatusStatPill(
                                    label: 'Absent',
                                    value: '$absentCount',
                                    color: const Color(0xFFDC2626),
                                    bgTint: const Color(0xFFFEE2E2),
                                    selected: _statusFilter == 'absent',
                                    onTap: () => _toggleStatusFilter('absent'),
                                  ),
                                ],
                              ),

                              const SizedBox(height: 20),

                              // Multi-Year Interactive Calendar Card
                              _ArchiveCalendarCard(
                                month: _calendarMonth,
                                selectedDate: _selectedCalendarDate,
                                records: scopeRecords,
                                availableYears: _calendarYears,
                                expanded: _calendarExpanded,
                                monthName: _monthName,
                                onToggleExpand: () => setState(() =>
                                    _calendarExpanded = !_calendarExpanded),
                                onPreviousMonth: () => setState(() {
                                  _calendarMonth = DateTime(
                                    _calendarMonth.year,
                                    _calendarMonth.month - 1,
                                  );
                                }),
                                onNextMonth: () => setState(() {
                                  _calendarMonth = DateTime(
                                    _calendarMonth.year,
                                    _calendarMonth.month + 1,
                                  );
                                }),
                                onYearChanged: (yr) => setState(() {
                                  _calendarMonth =
                                      DateTime(yr, _calendarMonth.month);
                                }),
                                onDateTap: (day) => setState(() {
                                  final isSame = _selectedCalendarDate !=
                                          null &&
                                      _selectedCalendarDate!.year == day.year &&
                                      _selectedCalendarDate!.month ==
                                          day.month &&
                                      _selectedCalendarDate!.day == day.day;
                                  _selectedCalendarDate = isSame ? null : day;
                                }),
                                onClearDate: () => setState(
                                    () => _selectedCalendarDate = null),
                              ),

                              // Academic Level, Year, Semester, Programme Filter Controls
                              if (levels.isNotEmpty ||
                                  years.isNotEmpty ||
                                  semesters.isNotEmpty ||
                                  programmes.isNotEmpty) ...[
                                const SizedBox(height: 20),
                                Row(
                                  children: [
                                    const Expanded(
                                      child: Text(
                                        'Academic Archive Filters',
                                        style: TextStyle(
                                          fontSize: 16.5,
                                          fontWeight: FontWeight.w800,
                                          color: kAppDeepNavy,
                                          letterSpacing: -0.3,
                                        ),
                                      ),
                                    ),
                                    if (hasAnyFilter)
                                      GestureDetector(
                                        onTap: _clearAllFilters,
                                        child: Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 10,
                                            vertical: 5,
                                          ),
                                          decoration: BoxDecoration(
                                            color: const Color(0xFFEEF2FF),
                                            borderRadius:
                                                BorderRadius.circular(12),
                                          ),
                                          child: const Text(
                                            'Reset all',
                                            style: TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w700,
                                              color: kAppRoyalBlue,
                                            ),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                SingleChildScrollView(
                                  scrollDirection: Axis.horizontal,
                                  child: Row(
                                    children: [
                                      for (final lvl in levels)
                                        _ArchiveFilterChip(
                                          label: 'Level $lvl',
                                          selected: _selectedLevel == lvl,
                                          onTap: () => setState(() {
                                            _selectedLevel =
                                                _selectedLevel == lvl
                                                    ? null
                                                    : lvl;
                                            _selectedCourseCode = null;
                                          }),
                                        ),
                                      for (final yr in years)
                                        _ArchiveFilterChip(
                                          label: yr,
                                          selected:
                                              _selectedAcademicYear == yr,
                                          onTap: () => setState(() {
                                            _selectedAcademicYear =
                                                _selectedAcademicYear == yr
                                                    ? null
                                                    : yr;
                                            _selectedCourseCode = null;
                                          }),
                                        ),
                                      for (final sem in semesters)
                                        _ArchiveFilterChip(
                                          label: _formatSemesterTitle(sem),
                                          selected: _selectedSemester == sem,
                                          onTap: () => setState(() {
                                            _selectedSemester =
                                                _selectedSemester == sem
                                                    ? null
                                                    : sem;
                                            _selectedCourseCode = null;
                                          }),
                                        ),
                                      if (programmes.length > 1)
                                        for (final prog in programmes)
                                          _ArchiveFilterChip(
                                            label: prog,
                                            selected:
                                                _selectedProgramme == prog,
                                            onTap: () => setState(() {
                                              _selectedProgramme =
                                                  _selectedProgramme == prog
                                                      ? null
                                                      : prog;
                                              _selectedCourseCode = null;
                                            }),
                                          ),
                                    ],
                                  ),
                                ),
                              ],

                              // Courses Across Levels & Semesters (Read-only Course Analytics)
                              if (filteredCourses.isNotEmpty) ...[
                                const SizedBox(height: 22),
                                Row(
                                  children: [
                                    const Expanded(
                                      child: Text(
                                        'Courses & Academic Terms',
                                        style: TextStyle(
                                          fontSize: 17,
                                          fontWeight: FontWeight.w800,
                                          color: kAppDeepNavy,
                                          letterSpacing: -0.3,
                                        ),
                                      ),
                                    ),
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
                                        '${filteredCourses.length} ${filteredCourses.length == 1 ? 'course' : 'courses'}',
                                        style: const TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w700,
                                          color: kAppTextMuted,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 12),
                                for (final course in filteredCourses)
                                  _CourseArchiveCard(
                                    course: course,
                                    selected:
                                        _selectedCourseCode == course.courseCode,
                                    onTap: () => setState(() {
                                      _selectedCourseCode =
                                          _selectedCourseCode ==
                                                  course.courseCode
                                              ? null
                                              : course.courseCode;
                                    }),
                                  ),
                              ],

                              const SizedBox(height: 22),

                              // Read-Only Recorded Sessions Log
                              Row(
                                children: [
                                  const Expanded(
                                    child: Text(
                                      'Recorded Sessions',
                                      style: TextStyle(
                                        fontSize: 17,
                                        fontWeight: FontWeight.w800,
                                        color: kAppDeepNavy,
                                        letterSpacing: -0.3,
                                      ),
                                    ),
                                  ),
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
                                      '${filteredRecords.length} ${filteredRecords.length == 1 ? 'entry' : 'entries'}',
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w700,
                                        color: kAppTextMuted,
                                      ),
                                    ),
                                  ),
                                ],
                              ),

                              if (_selectedCalendarDate != null ||
                                  _selectedCourseCode != null ||
                                  _statusFilter != 'all') ...[
                                const SizedBox(height: 10),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 6,
                                  children: [
                                    if (_selectedCalendarDate != null)
                                      _ActiveFilterChip(
                                        label: _formatDate(
                                            _selectedCalendarDate!),
                                        onClear: () => setState(() =>
                                            _selectedCalendarDate = null),
                                      ),
                                    if (_selectedCourseCode != null)
                                      _ActiveFilterChip(
                                        label: _selectedCourseCode!,
                                        onClear: () => setState(
                                            () => _selectedCourseCode = null),
                                      ),
                                    if (_statusFilter != 'all')
                                      _ActiveFilterChip(
                                        label: 'Status: $_statusFilter',
                                        onClear: () => setState(
                                            () => _statusFilter = 'all'),
                                      ),
                                  ],
                                ),
                              ],

                              const SizedBox(height: 14),

                              if (filteredRecords.isEmpty)
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 24,
                                    vertical: 34,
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
                                        width: 58,
                                        height: 58,
                                        decoration: const BoxDecoration(
                                          color: Color(0xFFEEF2FF),
                                          shape: BoxShape.circle,
                                        ),
                                        child: const Icon(
                                          Icons.history_rounded,
                                          size: 28,
                                          color: kAppRoyalBlue,
                                        ),
                                      ),
                                      const SizedBox(height: 14),
                                      const Text(
                                        'No session records found',
                                        style: TextStyle(
                                          fontSize: 16,
                                          fontWeight: FontWeight.w800,
                                          color: kAppDeepNavy,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        hasAnyFilter
                                            ? 'No recorded attendance matches your current date, course, or level filter.'
                                            : 'Recorded check-ins across your courses, levels, and academic years will appear here.',
                                        textAlign: TextAlign.center,
                                        style: const TextStyle(
                                          fontSize: 12.5,
                                          color: kAppTextMuted,
                                          height: 1.45,
                                        ),
                                      ),
                                    ],
                                  ),
                                )
                              else
                                ...List.generate(filteredRecords.length, (i) {
                                  final r = filteredRecords[i];
                                  return _TimelineHistoryRow(
                                    record: r,
                                    dateLabel: _formatDate(r.date),
                                    timeLabel:
                                        _formatTime(r.markedAt ?? r.date),
                                    isLast: i == filteredRecords.length - 1,
                                  );
                                }),
                            ],
                          ),
                        ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: FloatingPillNav(
        currentIndex: 3,
        onTap: widget.onTabChanged,
      ),
    );
  }
}

class _HistoryCircleBtn extends StatelessWidget {
  final IconData icon;
  final double iconSize;
  final VoidCallback onTap;

  const _HistoryCircleBtn({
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

class _SimpleProgressBar extends StatelessWidget {
  final int percentage;
  final Color barColor;
  final Color trackColor;

  const _SimpleProgressBar({
    required this.percentage,
    required this.barColor,
    required this.trackColor,
  });

  @override
  Widget build(BuildContext context) {
    final fillRatio = (percentage / 100).clamp(0.0, 1.0);
    return LayoutBuilder(
      builder: (context, constraints) {
        final totalW = constraints.maxWidth;
        return Stack(
          alignment: Alignment.centerLeft,
          children: [
            Container(
              width: totalW,
              height: 6,
              decoration: BoxDecoration(
                color: trackColor,
                borderRadius: BorderRadius.circular(4),
              ),
            ),
            Container(
              width: totalW * fillRatio,
              height: 6,
              decoration: BoxDecoration(
                color: barColor,
                borderRadius: BorderRadius.circular(4),
              ),
            ),
          ],
        );
      },
    );
  }
}

class _StatusStatPill extends StatelessWidget {
  final String label;
  final String value;
  final Color color;
  final Color bgTint;
  final bool selected;
  final VoidCallback onTap;

  const _StatusStatPill({
    required this.label,
    required this.value,
    required this.color,
    required this.bgTint,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
          decoration: BoxDecoration(
            color: selected ? bgTint : Colors.white,
            borderRadius: BorderRadius.circular(18),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0B0F172A),
                blurRadius: 14,
                offset: Offset(0, 5),
              ),
            ],
          ),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 6,
                    height: 6,
                    decoration: BoxDecoration(
                      color: color,
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 5),
                  Text(
                    value,
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                      color: selected ? color : kAppDeepNavy,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 3),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                  color: selected ? color : kAppTextMuted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ArchiveCalendarCard extends StatelessWidget {
  final DateTime month;
  final DateTime? selectedDate;
  final List<AttendanceHistoryRecord> records;
  final List<int> availableYears;
  final bool expanded;
  final String Function(int) monthName;
  final VoidCallback onToggleExpand;
  final VoidCallback onPreviousMonth;
  final VoidCallback onNextMonth;
  final ValueChanged<int> onYearChanged;
  final ValueChanged<DateTime> onDateTap;
  final VoidCallback onClearDate;

  const _ArchiveCalendarCard({
    required this.month,
    required this.selectedDate,
    required this.records,
    required this.availableYears,
    required this.expanded,
    required this.monthName,
    required this.onToggleExpand,
    required this.onPreviousMonth,
    required this.onNextMonth,
    required this.onYearChanged,
    required this.onDateTap,
    required this.onClearDate,
  });

  @override
  Widget build(BuildContext context) {
    final firstDay = DateTime(month.year, month.month, 1);
    final daysInMonth = DateTime(month.year, month.month + 1, 0).day;
    final leadingBlanks = firstDay.weekday - 1; // Mon=1 -> 0 blanks
    final totalCells = ((leadingBlanks + daysInMonth + 6) ~/ 7) * 7;

    final dayStatusMap = <int, String>{};
    for (final rec in records) {
      final d = rec.date.toLocal();
      if (d.year == month.year && d.month == month.month) {
        final existing = dayStatusMap[d.day];
        if (existing == null || rec.status == 'present') {
          dayStatusMap[d.day] = rec.status;
        }
      }
    }

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0B0F172A),
            blurRadius: 20,
            offset: Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        children: [
          Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: const Color(0xFFEEF2FF),
                  borderRadius: BorderRadius.circular(11),
                ),
                child: const Icon(
                  Icons.calendar_month_rounded,
                  color: kAppRoyalBlue,
                  size: 18,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${monthName(month.month)} ${month.year}',
                      style: const TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w800,
                        color: kAppDeepNavy,
                      ),
                    ),
                    Text(
                      selectedDate != null
                          ? 'Showing ${selectedDate!.day}/${selectedDate!.month}/${selectedDate!.year}'
                          : 'Tap any date or switch years',
                      style: const TextStyle(
                        fontSize: 11,
                        color: kAppTextMuted,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
              ),
              if (selectedDate != null)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: GestureDetector(
                    onTap: onClearDate,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFFEEF2FF),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Text(
                        'All dates',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: kAppRoyalBlue,
                        ),
                      ),
                    ),
                  ),
                ),
              GestureDetector(
                onTap: onToggleExpand,
                child: Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(
                    color: const Color(0xFFF4F6FB),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    expanded
                        ? Icons.keyboard_arrow_up_rounded
                        : Icons.keyboard_arrow_down_rounded,
                    color: kAppDeepNavy,
                    size: 20,
                  ),
                ),
              ),
            ],
          ),
          if (expanded) ...[
            const SizedBox(height: 12),
            Row(
              children: [
                GestureDetector(
                  onTap: onPreviousMonth,
                  child: Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      color: const Color(0xFFF4F6FB),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(
                      Icons.chevron_left_rounded,
                      color: kAppDeepNavy,
                      size: 20,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    height: 34,
                    decoration: BoxDecoration(
                      color: const Color(0xFFF4F6FB),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: DropdownButtonHideUnderline(
                      child: DropdownButton<int>(
                        value: availableYears.contains(month.year)
                            ? month.year
                            : availableYears.first,
                        isExpanded: true,
                        icon: const Icon(
                          Icons.expand_more_rounded,
                          size: 18,
                          color: kAppDeepNavy,
                        ),
                        style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w700,
                          color: kAppDeepNavy,
                        ),
                        items: availableYears
                            .map((yr) => DropdownMenuItem<int>(
                                  value: yr,
                                  child: Text('Year $yr'),
                                ))
                            .toList(),
                        onChanged: (yr) {
                          if (yr != null) onYearChanged(yr);
                        },
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                GestureDetector(
                  onTap: onNextMonth,
                  child: Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      color: const Color(0xFFF4F6FB),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(
                      Icons.chevron_right_rounded,
                      color: kAppDeepNavy,
                      size: 20,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                for (final w in const ['M', 'T', 'W', 'T', 'F', 'S', 'S'])
                  Expanded(
                    child: Center(
                      child: Text(
                        w,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: kAppTextMuted,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: totalCells,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 7,
                mainAxisSpacing: 4,
                crossAxisSpacing: 4,
                childAspectRatio: 1.05,
              ),
              itemBuilder: (context, idx) {
                final dayNumber = idx - leadingBlanks + 1;
                if (dayNumber < 1 || dayNumber > daysInMonth) {
                  return const SizedBox.shrink();
                }
                final date = DateTime(month.year, month.month, dayNumber);
                final isSelected = selectedDate != null &&
                    selectedDate!.year == date.year &&
                    selectedDate!.month == date.month &&
                    selectedDate!.day == date.day;
                final dayStatus = dayStatusMap[dayNumber];
                Color? dotColor;
                if (dayStatus == 'present' || dayStatus == 'excused') {
                  dotColor = const Color(0xFF059669);
                } else if (dayStatus == 'late') {
                  dotColor = kAppRollcallOrange;
                } else if (dayStatus == 'absent') {
                  dotColor = const Color(0xFFDC2626);
                } else if (dayStatus != null) {
                  dotColor = kAppRoyalBlue;
                }

                return GestureDetector(
                  onTap: () => onDateTap(date),
                  child: Container(
                    decoration: BoxDecoration(
                      color: isSelected
                          ? kAppRoyalBlue
                          : dayStatus != null
                              ? const Color(0xFFF4F6FB)
                              : Colors.transparent,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          '$dayNumber',
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: isSelected || dayStatus != null
                                ? FontWeight.w700
                                : FontWeight.w500,
                            color: isSelected ? Colors.white : kAppDeepNavy,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Container(
                          width: 4.5,
                          height: 4.5,
                          decoration: BoxDecoration(
                            color: dotColor == null
                                ? Colors.transparent
                                : isSelected
                                    ? Colors.white
                                    : dotColor,
                            shape: BoxShape.circle,
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ],
        ],
      ),
    );
  }
}

class _ArchiveFilterChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _ArchiveFilterChip({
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
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(
            color: selected ? kAppDeepNavy : Colors.white,
            borderRadius: BorderRadius.circular(20),
            boxShadow: const [
              BoxShadow(
                color: Color(0x090F172A),
                blurRadius: 10,
                offset: Offset(0, 3),
              ),
            ],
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

class _CourseArchiveCard extends StatelessWidget {
  final HistoryCourseRecord course;
  final bool selected;
  final VoidCallback onTap;

  const _CourseArchiveCard({
    required this.course,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final termLabel = [
      if (course.academicYear.trim().isNotEmpty) course.academicYear.trim(),
      if (course.semester.trim().isNotEmpty) course.semester.trim(),
    ].join(' · ');

    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFFEEF2FF) : Colors.white,
          borderRadius: BorderRadius.circular(22),
          boxShadow: const [
            BoxShadow(
              color: Color(0x0B0F172A),
              blurRadius: 18,
              offset: Offset(0, 6),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 9,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: selected
                              ? Colors.white
                              : const Color(0xFFEEF2FF),
                          borderRadius: BorderRadius.circular(9),
                        ),
                        child: Text(
                          course.courseCode,
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w800,
                            color: kAppRoyalBlue,
                          ),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF4F6FB),
                          borderRadius: BorderRadius.circular(9),
                        ),
                        child: Text(
                          'Level ${course.level}',
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: kAppDeepNavy,
                          ),
                        ),
                      ),
                      if (course.archived)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF1F5F9),
                            borderRadius: BorderRadius.circular(9),
                          ),
                          child: const Text(
                            'Completed',
                            style: TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w700,
                              color: kAppTextMuted,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  course.totalSessions > 0 ? '${course.percentage}%' : '--',
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                    color: kAppDeepNavy,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 9),
            Text(
              course.courseTitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w800,
                color: kAppDeepNavy,
              ),
            ),
            if (course.programme.trim().isNotEmpty || termLabel.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(
                [
                  if (course.programme.trim().isNotEmpty)
                    course.programme.trim(),
                  if (termLabel.isNotEmpty) termLabel,
                ].join(' · '),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 11.5,
                  color: kAppTextMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
            const SizedBox(height: 11),
            _SimpleProgressBar(
              percentage: course.percentage,
              barColor: kAppRoyalBlue,
              trackColor: const Color(0xFFE9EDF5),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: Text(
                    course.lecturerName.trim().isNotEmpty
                        ? course.lecturerName.trim()
                        : 'Assigned Lecturer',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11.5,
                      color: kAppTextMuted,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                Text(
                  course.totalSessions > 0
                      ? '${course.attendedCount}/${course.totalSessions} sessions'
                      : 'No sessions recorded yet',
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: kAppDeepNavy,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ActiveFilterChip extends StatelessWidget {
  final String label;
  final VoidCallback onClear;

  const _ActiveFilterChip({
    required this.label,
    required this.onClear,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
      decoration: BoxDecoration(
        color: const Color(0xFFEEF2FF),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            style: const TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              color: kAppRoyalBlue,
            ),
          ),
          const SizedBox(width: 5),
          GestureDetector(
            onTap: onClear,
            child: const Icon(
              Icons.close_rounded,
              size: 14,
              color: kAppRoyalBlue,
            ),
          ),
        ],
      ),
    );
  }
}

class _TimelineHistoryRow extends StatelessWidget {
  final AttendanceHistoryRecord record;
  final String dateLabel;
  final String timeLabel;
  final bool isLast;

  const _TimelineHistoryRow({
    required this.record,
    required this.dateLabel,
    required this.timeLabel,
    required this.isLast,
  });

  @override
  Widget build(BuildContext context) {
    final status = record.status;
    final String statusLabel;
    final Color fgColor;
    final Color bgColor;
    final IconData statusIcon;

    switch (status) {
      case 'present':
        statusLabel = 'Present';
        fgColor = const Color(0xFF047857);
        bgColor = const Color(0xFFECFDF5);
        statusIcon = Icons.check_circle_rounded;
        break;
      case 'late':
        statusLabel = 'Late';
        fgColor = const Color(0xFFB45309);
        bgColor = const Color(0xFFFEF3C7);
        statusIcon = Icons.schedule_rounded;
        break;
      case 'absent':
        statusLabel = 'Absent';
        fgColor = const Color(0xFFB91C1C);
        bgColor = const Color(0xFFFEE2E2);
        statusIcon = Icons.cancel_rounded;
        break;
      case 'excused':
        statusLabel = 'Excused';
        fgColor = kAppRoyalBlue;
        bgColor = const Color(0xFFEEF2FF);
        statusIcon = Icons.verified_user_rounded;
        break;
      default:
        statusLabel = 'Needs review';
        fgColor = const Color(0xFF6D28D9);
        bgColor = const Color(0xFFF3E8FF);
        statusIcon = Icons.hourglass_top_rounded;
    }

    final metaParts = [
      '$dateLabel · $timeLabel',
      if (record.venue.trim().isNotEmpty) record.venue.trim(),
      if (record.lecturerName.trim().isNotEmpty) record.lecturerName.trim(),
    ];

    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 24,
            child: Column(
              children: [
                const SizedBox(height: 18),
                Container(
                  width: 14,
                  height: 14,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: bgColor,
                    shape: BoxShape.circle,
                  ),
                  child: Container(
                    width: 7,
                    height: 7,
                    decoration: BoxDecoration(
                      color: fgColor,
                      shape: BoxShape.circle,
                    ),
                  ),
                ),
                if (!isLast)
                  Expanded(
                    child: Container(
                      width: 2,
                      margin: const EdgeInsets.symmetric(vertical: 4),
                      color: const Color(0xFFE2E8F0),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(15),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x0B0F172A),
                    blurRadius: 16,
                    offset: Offset(0, 6),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEEF2FF),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          record.courseCode,
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            color: kAppRoyalBlue,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      Text(
                        'Level ${record.level}',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: kAppTextMuted,
                        ),
                      ),
                      const Spacer(),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 9,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: bgColor,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(statusIcon, size: 12, color: fgColor),
                            const SizedBox(width: 4),
                            Text(
                              statusLabel,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: fgColor,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    record.topic.isNotEmpty
                        ? record.topic
                        : record.courseTitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 14.5,
                      fontWeight: FontWeight.w700,
                      color: kAppDeepNavy,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    metaParts.join(' · '),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11.5,
                      color: kAppTextMuted,
                      height: 1.35,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
