import 'dart:async';
import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import '../widgets/floating_pill_nav.dart';

class _CourseAttendanceSummary {
  final String courseCode;
  final String courseTitle;
  final String lecturerName;
  final int attended;
  final int total;

  const _CourseAttendanceSummary({
    required this.courseCode,
    required this.courseTitle,
    required this.lecturerName,
    required this.attended,
    required this.total,
  });

  int get percentage => total > 0 ? ((attended / total) * 100).round() : 0;
}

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
  int _percentage = 0;
  int _totalSessions = 0;
  int _attendedCount = 0;
  int _threshold = 75;
  String _currentSemester = '';
  String _currentAcademicYear = '';
  List<AttendanceHistoryRecord> _records = [];
  String _recordPeriod = 'All time';
  String _statusFilter = 'all';
  String? _selectedCourseCode;
  bool _isLoading = true;
  String? _loadError;
  Timer? _refreshTimer;

  List<AttendanceHistoryRecord> get _filteredRecords {
    final now = DateTime.now();
    return _records.where((record) {
      final date = record.date.toLocal();
      switch (_recordPeriod) {
        case 'This month':
          if (date.year != now.year || date.month != now.month) return false;
          break;
        case 'Last 30 days':
          if (date.isBefore(now.subtract(const Duration(days: 30)))) {
            return false;
          }
          break;
      }
      if (_selectedCourseCode != null &&
          record.courseCode != _selectedCourseCode) {
        return false;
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

  List<_CourseAttendanceSummary> get _courseSummaries {
    final grouped = <String, List<AttendanceHistoryRecord>>{};
    for (final record in _records) {
      grouped.putIfAbsent(record.courseCode, () => []).add(record);
    }
    return grouped.entries.map((entry) {
      final items = entry.value;
      final first = items.first;
      final attended = items
          .where((r) => r.status == 'present' || r.status == 'late')
          .length;
      return _CourseAttendanceSummary(
        courseCode: entry.key,
        courseTitle: first.courseTitle,
        lecturerName: first.lecturerName,
        attended: attended,
        total: items.length,
      );
    }).toList()
      ..sort((a, b) => a.courseCode.compareTo(b.courseCode));
  }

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
        _totalSessions = total;
        _attendedCount = attendedInt;
        _percentage = pct;
        _threshold = (data['thresholdPercentage'] ?? 75) as int;
        _currentSemester = (data['currentSemester'] ?? '') as String;
        _currentAcademicYear = (data['currentAcademicYear'] ?? '') as String;
        if (_selectedCourseCode != null &&
            !records.any((r) => r.courseCode == _selectedCourseCode)) {
          _selectedCourseCode = null;
        }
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
    return '${days[local.weekday - 1]}, ${local.day} ${months[local.month - 1]}';
  }

  String _formatTime(DateTime d) {
    final local = d.toLocal();
    final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
    final minute = local.minute.toString().padLeft(2, '0');
    return '$hour:$minute ${local.hour < 12 ? 'AM' : 'PM'}';
  }

  void _toggleStatusFilter(String key) {
    setState(() {
      _statusFilter = _statusFilter == key ? 'all' : key;
    });
  }

  @override
  Widget build(BuildContext context) {
    final presentCount = _records.where((r) => r.status == 'present').length;
    final lateCount = _records.where((r) => r.status == 'late').length;
    final absentCount = _records.where((r) => r.status == 'absent').length;
    final reviewCount = _records
        .where((r) =>
            r.status != 'present' &&
            r.status != 'late' &&
            r.status != 'absent' &&
            r.status != 'excused')
        .length;
    final meetsMinimum = _totalSessions == 0 || _percentage >= _threshold;
    final courseSummaries = _courseSummaries;
    final filteredRecords = _filteredRecords;
    final termParts = [
      if (_currentSemester.trim().isNotEmpty) _currentSemester.trim(),
      if (_currentAcademicYear.trim().isNotEmpty) _currentAcademicYear.trim(),
    ];
    final hasActiveFilters =
        _statusFilter != 'all' || _selectedCourseCode != null;

    return Scaffold(
      backgroundColor: kAppBg,
      extendBody: true,
      body: SafeArea(
        bottom: false,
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
                      padding: const EdgeInsets.fromLTRB(20, 12, 20, 118),
                      children: [
                        // Top Bar
                        Row(
                          children: [
                            _HistoryCircleBtn(
                              icon: Icons.chevron_left_rounded,
                              iconSize: 26,
                              onTap: () => widget.onTabChanged(0),
                            ),
                            const Expanded(
                              child: Text(
                                'Attendance History',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 18,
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

                        const SizedBox(height: 18),

                        // Hero Standing Card with Threshold Progress
                        Container(
                          clipBehavior: Clip.antiAlias,
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                              colors: [
                                Color(0xFF060E36),
                                kAppDeepNavy,
                                Color(0xFF1E3A8A),
                              ],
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
                          child: Padding(
                            padding: const EdgeInsets.all(20),
                            child: Column(
                              children: [
                                Row(
                                  children: [
                                    if (termParts.isNotEmpty)
                                      Flexible(
                                        child: Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 10,
                                            vertical: 5,
                                          ),
                                          decoration: BoxDecoration(
                                            color: Colors.white
                                                .withValues(alpha: 0.12),
                                            borderRadius:
                                                BorderRadius.circular(16),
                                          ),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              const Icon(
                                                Icons.calendar_today_rounded,
                                                size: 11,
                                                color: kAppRollcallOrange,
                                              ),
                                              const SizedBox(width: 6),
                                              Flexible(
                                                child: Text(
                                                  termParts.join(' · '),
                                                  maxLines: 1,
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                  style: const TextStyle(
                                                    color: Colors.white,
                                                    fontSize: 11.5,
                                                    fontWeight: FontWeight.w600,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      )
                                    else
                                      const SizedBox.shrink(),
                                    const Spacer(),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 10,
                                        vertical: 5,
                                      ),
                                      decoration: BoxDecoration(
                                        color: meetsMinimum
                                            ? kAppRollcallOrange
                                                .withValues(alpha: 0.20)
                                            : const Color(0xFFEF4444)
                                                .withValues(alpha: 0.22),
                                        borderRadius: BorderRadius.circular(16),
                                      ),
                                      child: Text(
                                        _totalSessions == 0
                                            ? 'Min $_threshold%'
                                            : meetsMinimum
                                                ? 'Eligible (≥$_threshold%)'
                                                : 'Below $_threshold%',
                                        style: TextStyle(
                                          color: meetsMinimum
                                              ? kAppRollcallOrange
                                              : const Color(0xFFFCA5A5),
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 18),
                                Row(
                                  children: [
                                    SizedBox(
                                      width: 96,
                                      height: 96,
                                      child: Stack(
                                        alignment: Alignment.center,
                                        children: [
                                          SizedBox(
                                            width: 92,
                                            height: 92,
                                            child: CircularProgressIndicator(
                                              value: (_percentage / 100)
                                                  .clamp(0.0, 1.0),
                                              strokeWidth: 8.5,
                                              backgroundColor: Colors.white
                                                  .withValues(alpha: 0.14),
                                              valueColor:
                                                  AlwaysStoppedAnimation<Color>(
                                                meetsMinimum
                                                    ? kAppRollcallOrange
                                                    : const Color(0xFFF87171),
                                              ),
                                              strokeCap: StrokeCap.round,
                                            ),
                                          ),
                                          Column(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              Text(
                                                '$_percentage%',
                                                style: const TextStyle(
                                                  color: Colors.white,
                                                  fontSize: 22,
                                                  fontWeight: FontWeight.w800,
                                                  height: 1.0,
                                                ),
                                              ),
                                              const SizedBox(height: 3),
                                              Text(
                                                'Rate',
                                                style: TextStyle(
                                                  color: Colors.white
                                                      .withValues(alpha: 0.65),
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w600,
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
                                            '$_attendedCount of $_totalSessions sessions',
                                            style: const TextStyle(
                                              color: Colors.white,
                                              fontSize: 19,
                                              fontWeight: FontWeight.w800,
                                              letterSpacing: -0.3,
                                            ),
                                          ),
                                          const SizedBox(height: 4),
                                          Text(
                                            'Index ${widget.studentIndex}',
                                            style: TextStyle(
                                              color: Colors.white
                                                  .withValues(alpha: 0.72),
                                              fontSize: 12.5,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                          const SizedBox(height: 12),
                                          _ThresholdProgressBar(
                                            percentage: _percentage,
                                            threshold: _threshold,
                                            barColor: meetsMinimum
                                                ? kAppRollcallOrange
                                                : const Color(0xFFF87171),
                                            trackColor: Colors.white
                                                .withValues(alpha: 0.16),
                                            markerColor: Colors.white,
                                          ),
                                          const SizedBox(height: 5),
                                          Text(
                                            'Exam eligibility threshold: $_threshold%',
                                            style: TextStyle(
                                              color: Colors.white
                                                  .withValues(alpha: 0.68),
                                              fontSize: 10.5,
                                              fontWeight: FontWeight.w500,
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
                        ),

                        const SizedBox(height: 14),

                        // Interactive Status Filter Row
                        Row(
                          children: [
                            _StatusStatPill(
                              label: 'Present',
                              value: '$presentCount',
                              color: const Color(0xFF059669),
                              selected: _statusFilter == 'present',
                              onTap: () => _toggleStatusFilter('present'),
                            ),
                            const SizedBox(width: 8),
                            _StatusStatPill(
                              label: 'Late',
                              value: '$lateCount',
                              color: kAppRollcallOrange,
                              selected: _statusFilter == 'late',
                              onTap: () => _toggleStatusFilter('late'),
                            ),
                            const SizedBox(width: 8),
                            _StatusStatPill(
                              label: 'Review',
                              value: '$reviewCount',
                              color: const Color(0xFF7C3AED),
                              selected: _statusFilter == 'review',
                              onTap: () => _toggleStatusFilter('review'),
                            ),
                            const SizedBox(width: 8),
                            _StatusStatPill(
                              label: 'Absent',
                              value: '$absentCount',
                              color: const Color(0xFFDC2626),
                              selected: _statusFilter == 'absent',
                              onTap: () => _toggleStatusFilter('absent'),
                            ),
                          ],
                        ),

                        if (courseSummaries.isNotEmpty) ...[
                          const SizedBox(height: 22),
                          Row(
                            children: [
                              const Text(
                                'Attendance by Course',
                                style: TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w800,
                                  color: kAppDeepNavy,
                                ),
                              ),
                              const Spacer(),
                              if (_selectedCourseCode != null)
                                GestureDetector(
                                  onTap: () => setState(
                                    () => _selectedCourseCode = null,
                                  ),
                                  child: const Text(
                                    'Show all',
                                    style: TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w700,
                                      color: kAppRoyalBlue,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          for (final item in courseSummaries)
                            _CourseBreakdownCard(
                              summary: item,
                              threshold: _threshold,
                              selected:
                                  _selectedCourseCode == item.courseCode,
                              onTap: () => setState(() {
                                _selectedCourseCode =
                                    _selectedCourseCode == item.courseCode
                                        ? null
                                        : item.courseCode;
                              }),
                            ),
                        ],

                        const SizedBox(height: 20),

                        // Section Title + Segmented Period Switcher
                        const Text(
                          'Session Records',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: kAppDeepNavy,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(
                            color: const Color(0xFFE2E8F0).withValues(alpha: 0.7),
                            borderRadius: BorderRadius.circular(18),
                          ),
                          child: Row(
                            children: [
                              for (final period in const [
                                'All time',
                                'This month',
                                'Last 30 days',
                              ])
                                Expanded(
                                  child: GestureDetector(
                                    onTap: () =>
                                        setState(() => _recordPeriod = period),
                                    child: AnimatedContainer(
                                      duration:
                                          const Duration(milliseconds: 180),
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 9,
                                      ),
                                      decoration: BoxDecoration(
                                        color: _recordPeriod == period
                                            ? Colors.white
                                            : Colors.transparent,
                                        borderRadius: BorderRadius.circular(14),
                                        boxShadow: _recordPeriod == period
                                            ? kCardShadow
                                            : null,
                                      ),
                                      child: Text(
                                        period == 'Last 30 days'
                                            ? 'Last 30d'
                                            : period,
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: _recordPeriod == period
                                              ? FontWeight.w700
                                              : FontWeight.w600,
                                          color: _recordPeriod == period
                                              ? kAppDeepNavy
                                              : kAppTextMuted,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),

                        if (hasActiveFilters) ...[
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            children: [
                              if (_selectedCourseCode != null)
                                _ActiveFilterChip(
                                  label: _selectedCourseCode!,
                                  onClear: () => setState(
                                    () => _selectedCourseCode = null,
                                  ),
                                ),
                              if (_statusFilter != 'all')
                                _ActiveFilterChip(
                                  label: 'Status: $_statusFilter',
                                  onClear: () =>
                                      setState(() => _statusFilter = 'all'),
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
                              border: Border.all(
                                color: const Color(0xFFE2E8F0),
                              ),
                              boxShadow: kCardShadow,
                            ),
                            child: Column(
                              children: [
                                Container(
                                  width: 58,
                                  height: 58,
                                  decoration: const BoxDecoration(
                                    color: Color(0xFFEFF6FF),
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
                                    fontSize: 15.5,
                                    fontWeight: FontWeight.w800,
                                    color: kAppDeepNavy,
                                  ),
                                ),
                                const SizedBox(height: 5),
                                Text(
                                  hasActiveFilters ||
                                          _recordPeriod != 'All time'
                                      ? 'Try clearing active filters or switching back to All time.'
                                      : 'Checked-in and finalized course sessions will appear on your timeline here.',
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
                              timeLabel: _formatTime(r.markedAt ?? r.date),
                              isLast: i == filteredRecords.length - 1,
                            );
                          }),
                      ],
                    ),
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
          color: kAppCardWhite,
          shape: BoxShape.circle,
          boxShadow: kCardShadow,
        ),
        child: Icon(icon, size: iconSize, color: kAppDeepNavy),
      ),
    );
  }
}

class _ThresholdProgressBar extends StatelessWidget {
  final int percentage;
  final int threshold;
  final Color barColor;
  final Color trackColor;
  final Color markerColor;

  const _ThresholdProgressBar({
    required this.percentage,
    required this.threshold,
    required this.barColor,
    required this.trackColor,
    required this.markerColor,
  });

  @override
  Widget build(BuildContext context) {
    final fillRatio = (percentage / 100).clamp(0.0, 1.0);
    final markerRatio = (threshold / 100).clamp(0.05, 0.95);
    return LayoutBuilder(
      builder: (context, constraints) {
        final totalW = constraints.maxWidth;
        return SizedBox(
          height: 10,
          child: Stack(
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
              Positioned(
                left: (totalW * markerRatio) - 1,
                top: 0,
                bottom: 0,
                child: Container(
                  width: 2,
                  decoration: BoxDecoration(
                    color: markerColor,
                    borderRadius: BorderRadius.circular(1),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _StatusStatPill extends StatelessWidget {
  final String label;
  final String value;
  final Color color;
  final bool selected;
  final VoidCallback onTap;

  const _StatusStatPill({
    required this.label,
    required this.value,
    required this.color,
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
          padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 6),
          decoration: BoxDecoration(
            color: selected ? color.withValues(alpha: 0.08) : Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: selected ? color : const Color(0xFFE2E8F0),
              width: selected ? 1.5 : 1,
            ),
            boxShadow: kCardShadow,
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
              const SizedBox(height: 2),
              Text(
                label,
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

class _CourseBreakdownCard extends StatelessWidget {
  final _CourseAttendanceSummary summary;
  final int threshold;
  final bool selected;
  final VoidCallback onTap;

  const _CourseBreakdownCard({
    required this.summary,
    required this.threshold,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final onTrack = summary.percentage >= threshold;
    final accent = onTrack ? const Color(0xFF059669) : const Color(0xFFDC2626);
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(15),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFFEFF6FF) : Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: selected ? kAppRoyalBlue : const Color(0xFFE2E8F0),
            width: selected ? 1.5 : 1,
          ),
          boxShadow: kCardShadow,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xFFEFF6FF),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    summary.courseCode,
                    style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                      color: kAppRoyalBlue,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    summary.courseTitle.isNotEmpty
                        ? summary.courseTitle
                        : summary.courseCode,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: kAppDeepNavy,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  '${summary.percentage}%',
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                    color: accent,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            _ThresholdProgressBar(
              percentage: summary.percentage,
              threshold: threshold,
              barColor: accent,
              trackColor: const Color(0xFFE2E8F0),
              markerColor: kAppDeepNavy.withValues(alpha: 0.45),
            ),
            const SizedBox(height: 7),
            Row(
              children: [
                Expanded(
                  child: Text(
                    summary.lecturerName.trim().isNotEmpty
                        ? '${summary.lecturerName} · ${summary.attended} of ${summary.total} sessions'
                        : '${summary.attended} of ${summary.total} sessions',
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
                  'Min $threshold%',
                  style: const TextStyle(
                    fontSize: 11,
                    color: kAppTextMuted,
                    fontWeight: FontWeight.w600,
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
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: const Color(0xFFEFF6FF),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFBFDBFE)),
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
        bgColor = const Color(0xFFEFF6FF);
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
          // Timeline Rail
          SizedBox(
            width: 24,
            child: Column(
              children: [
                const SizedBox(height: 18),
                Container(
                  width: 12,
                  height: 12,
                  decoration: BoxDecoration(
                    color: bgColor,
                    shape: BoxShape.circle,
                    border: Border.all(color: fgColor, width: 2.5),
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
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: const Color(0xFFE2E8F0)),
                boxShadow: kCardShadow,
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
                          color: const Color(0xFFEFF6FF),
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
