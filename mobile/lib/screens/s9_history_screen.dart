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
  int _percentage = 0;
  int _totalSessions = 0;
  int _attendedCount = 0;
  int _threshold = 75;
  List<AttendanceHistoryRecord> _records = [];
  String _recordPeriod = 'All time';
  bool _isLoading = true;
  String? _loadError;
  Timer? _refreshTimer;

  List<AttendanceHistoryRecord> get _filteredRecords {
    final now = DateTime.now();
    return _records.where((record) {
      final date = record.date.toLocal();
      switch (_recordPeriod) {
        case 'This month':
          return date.year == now.year && date.month == now.month;
        case 'Last 30 days':
          return !date.isBefore(now.subtract(const Duration(days: 30)));
        default:
          return true;
      }
    }).toList();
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
      final records =
          rawList.map((r) => AttendanceHistoryRecord.fromJson(r)).toList();

      final total = data['totalSessions'] ?? records.length;
      final attended = data['attendedCount'] ??
          records
              .where((r) => r.status == 'present' || r.status == 'late')
              .length;
      final pct = total > 0 ? ((attended / total) * 100).round() : 0;

      if (!mounted) return;
      setState(() {
        _records = records;
        _totalSessions = total as int;
        _attendedCount =
            attended is int ? attended : (attended as double).round();
        _percentage = pct;
        _threshold = (data['thresholdPercentage'] ?? 75) as int;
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
    return '${days[d.weekday - 1]}, ${d.day} ${months[d.month - 1]}';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kAppBg,
      extendBody: true,
      body: SafeArea(
        child: _isLoading
            ? const Center(child: CircularProgressIndicator(color: kAppGreen))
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
                    color: kAppGreen,
                    onRefresh: _loadHistory,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(20, 12, 20, 110),
                      children: [
                        // Top Bar
                        Row(
                          children: [
                            GestureDetector(
                              onTap: () => widget.onTabChanged(0),
                              child: Container(
                                width: 44,
                                height: 44,
                                decoration: const BoxDecoration(
                                  color: kAppCardWhite,
                                  shape: BoxShape.circle,
                                  boxShadow: kCardShadow,
                                ),
                                child: const Icon(Icons.chevron_left_rounded,
                                    size: 26, color: kAppTextDark),
                              ),
                            ),
                            const Expanded(
                              child: Text(
                                'Attendance Log',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 17,
                                    color: kAppTextDark),
                              ),
                            ),
                            Container(
                              width: 44,
                              height: 44,
                              decoration: const BoxDecoration(
                                color: kAppCardWhite,
                                shape: BoxShape.circle,
                                boxShadow: kCardShadow,
                              ),
                              child: const Icon(Icons.more_horiz,
                                  size: 20, color: kAppTextDark),
                            ),
                          ],
                        ),

                        const SizedBox(height: 24),

                        // Circular Progress Dial
                        Center(
                          child: Container(
                            width: 170,
                            height: 170,
                            padding: const EdgeInsets.all(12),
                            decoration: const BoxDecoration(
                              shape: BoxShape.circle,
                              color: kAppBlackHalo,
                            ),
                            child: Container(
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                gradient: const RadialGradient(
                                  center: Alignment(-0.2, -0.3),
                                  radius: 1.0,
                                  colors: [
                                    Color(0xFF374151),
                                    Color(0xFF1F2937),
                                    kAppBlack
                                  ],
                                ),
                                boxShadow: [
                                  BoxShadow(
                                    color: Colors.black.withValues(alpha: 0.35),
                                    blurRadius: 28,
                                    offset: const Offset(0, 10),
                                  ),
                                ],
                              ),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Text(
                                    '$_percentage%',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 36,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  const Text(
                                    'Standing',
                                    style: TextStyle(
                                        color: Colors.white70, fontSize: 12),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),

                        const SizedBox(height: 16),

                        Center(
                          child: Text(
                            '$_attendedCount of $_totalSessions sessions · minimum $_threshold%',
                            style: const TextStyle(
                                fontSize: 13, color: kAppTextMuted),
                          ),
                        ),

                        const SizedBox(height: 24),

                        // Attendance Log Header
                        Row(
                          children: [
                            const Text(
                              'Attendance Log',
                              style: TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w700,
                                  color: kAppTextDark),
                            ),
                            const Spacer(),
                            PopupMenuButton<String>(
                              onSelected: (period) =>
                                  setState(() => _recordPeriod = period),
                              itemBuilder: (context) => const [
                                PopupMenuItem(
                                    value: 'All time', child: Text('All time')),
                                PopupMenuItem(
                                    value: 'This month',
                                    child: Text('This month')),
                                PopupMenuItem(
                                    value: 'Last 30 days',
                                    child: Text('Last 30 days')),
                              ],
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 12, vertical: 6),
                                decoration: BoxDecoration(
                                  color: kAppCardWhite,
                                  borderRadius: BorderRadius.circular(20),
                                  border: Border.all(
                                      color: const Color(0xFFE5E7EB)),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      _recordPeriod,
                                      style: const TextStyle(
                                          fontSize: 12,
                                          color: Color(0xFF374151),
                                          fontWeight: FontWeight.w500),
                                    ),
                                    const SizedBox(width: 4),
                                    const Icon(Icons.keyboard_arrow_down,
                                        size: 16, color: kAppTextMuted),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),

                        const SizedBox(height: 12),

                        // Grey Table Header
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 16, vertical: 11),
                          decoration: BoxDecoration(
                            color: kAppTableHeader,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: const Row(
                            children: [
                              Expanded(
                                  flex: 3,
                                  child: Text('Date',
                                      style: TextStyle(
                                          color: Colors.white,
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600))),
                              Expanded(
                                  flex: 2,
                                  child: Text('Course',
                                      style: TextStyle(
                                          color: Colors.white,
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600))),
                              Expanded(
                                  flex: 2,
                                  child: Text('Status',
                                      style: TextStyle(
                                          color: Colors.white,
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600))),
                              Expanded(
                                  flex: 2,
                                  child: Text('Topic',
                                      style: TextStyle(
                                          color: Colors.white,
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600),
                                      textAlign: TextAlign.right)),
                            ],
                          ),
                        ),

                        if (_filteredRecords.isEmpty)
                          const Padding(
                            padding: EdgeInsets.symmetric(vertical: 24),
                            child: Center(
                              child: Text(
                                  'No attendance records for this period',
                                  style: TextStyle(
                                      fontSize: 13, color: kAppTextMuted)),
                            ),
                          )
                        else
                          Container(
                            margin: const EdgeInsets.only(top: 4),
                            decoration: BoxDecoration(
                              color: kAppCardWhite,
                              borderRadius: BorderRadius.circular(12),
                              boxShadow: kCardShadow,
                            ),
                            child: Column(
                              children: _filteredRecords.map((r) {
                                final isPresent = r.status == 'present';
                                final isLate = r.status == 'late';
                                final statusLabel = isPresent
                                    ? 'Present'
                                    : isLate
                                        ? 'Late'
                                        : r.status == 'absent'
                                            ? 'Absent'
                                            : r.status == 'excused'
                                                ? 'Excused'
                                                : 'Review';
                                final statusColor = isPresent
                                    ? kAppBlack
                                    : isLate
                                        ? const Color(0xFFEF6C00)
                                        : const Color(0xFF9CA3AF);
                                return Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 16, vertical: 13),
                                  decoration: const BoxDecoration(
                                    border: Border(
                                        bottom: BorderSide(
                                            color: Color(0xFFF3F4F6))),
                                  ),
                                  child: Row(
                                    children: [
                                      Expanded(
                                        flex: 3,
                                        child: Text(
                                          _formatDate(r.date),
                                          style: const TextStyle(
                                              fontSize: 12.5,
                                              fontWeight: FontWeight.w600,
                                              color: kAppTextDark),
                                        ),
                                      ),
                                      Expanded(
                                        flex: 2,
                                        child: Text(r.courseCode,
                                            style: const TextStyle(
                                                fontSize: 12.5,
                                                color: Color(0xFF374151))),
                                      ),
                                      Expanded(
                                        flex: 2,
                                        child: Text(statusLabel,
                                            style: TextStyle(
                                                fontSize: 12.5,
                                                color: statusColor,
                                                fontWeight: FontWeight.w600)),
                                      ),
                                      Expanded(
                                        flex: 2,
                                        child: Text(
                                          r.topic.length > 12
                                              ? '${r.topic.substring(0, 12)}…'
                                              : r.topic,
                                          textAlign: TextAlign.right,
                                          style: const TextStyle(
                                              fontSize: 11.5,
                                              color: Color(0xFF6B7280)),
                                        ),
                                      ),
                                    ],
                                  ),
                                );
                              }).toList(),
                            ),
                          ),
                      ],
                    ),
                  ),
      ),
      bottomNavigationBar: FloatingPillNav(
        currentIndex: 2,
        onTap: widget.onTabChanged,
      ),
    );
  }
}
