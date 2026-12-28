import 'dart:async';
import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import 's6_join_session_screen.dart';

class ClassDetailsScreen extends StatefulWidget {
  final ApiService api;
  final EnrolledClass enrolledClass;
  final String studentIndex;

  const ClassDetailsScreen({
    super.key,
    required this.api,
    required this.enrolledClass,
    required this.studentIndex,
  });

  @override
  State<ClassDetailsScreen> createState() => _ClassDetailsScreenState();
}

class _ClassDetailsScreenState extends State<ClassDetailsScreen>
    with WidgetsBindingObserver {
  late EnrolledClass _enrolledClass;
  Timer? _refreshTimer;
  StreamSubscription<Map<String, dynamic>>? _wsSubscription;
  String? _refreshError;

  @override
  void initState() {
    super.initState();
    _enrolledClass = widget.enrolledClass;
    WidgetsBinding.instance.addObserver(this);
    widget.api.ensureRealtimeConnected();
    _wsSubscription = widget.api.realtimeEvents.listen((event) {
      if (!mounted || event['event'] == 'connected') return;
      _refreshClass();
    });
    _refreshTimer = Timer.periodic(
      const Duration(seconds: 45),
      (_) => _refreshClass(),
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _refreshTimer?.cancel();
    _wsSubscription?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refreshClass();
  }

  Future<void> _refreshClass() async {
    try {
      final summary = await widget.api.getMyClassesSummary();
      final classes = summary['classes'] as List<EnrolledClass>;
      final latest = classes.where((item) => item.id == _enrolledClass.id);
      if (!mounted || latest.isEmpty) return;
      setState(() {
        _enrolledClass = latest.first;
        _refreshError = null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(
          () => _refreshError = error.toString().replaceAll('Exception: ', ''));
      debugPrint('Class details refresh failed: $_refreshError');
    }
  }

  String _formatDate(DateTime dateTime) {
    final local = dateTime.toLocal();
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
      'Dec',
    ];
    return '${local.day} ${months[local.month - 1]} ${local.year}, '
        '${local.hour.toString().padLeft(2, '0')}:'
        '${local.minute.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final activeSession = _enrolledClass.activeSession;
    final scheduledSession = _enrolledClass.scheduledSession;
    final isOpen = activeSession?.status == 'open';

    return Scaffold(
      backgroundColor: kAppBg,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 10),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: () => Navigator.pop(context),
                    child: Container(
                      width: 44,
                      height: 44,
                      decoration: const BoxDecoration(
                        color: kAppCardWhite,
                        shape: BoxShape.circle,
                        boxShadow: kCardShadow,
                      ),
                      child: const Icon(
                        Icons.chevron_left_rounded,
                        size: 24,
                        color: kAppDeepNavy,
                      ),
                    ),
                  ),
                  const Expanded(
                    child: Text(
                      'Course details',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 17.5,
                        color: kAppDeepNavy,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  const SizedBox(width: 44),
                ],
              ),
            ),
            Expanded(
              child: RefreshIndicator(
                color: kAppRoyalBlue,
                onRefresh: _refreshClass,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
                  children: [
            if (_refreshError != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: AppErrorState(
                  title: 'Course status could not refresh',
                  message: _refreshError!,
                  actionLabel: 'Try Again',
                  onAction: _refreshClass,
                  ),
              ),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: kAppCardWhite,
                borderRadius: BorderRadius.circular(22),
                boxShadow: kCardShadow,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _enrolledClass.courseCode,
                    style: const TextStyle(
                      color: kAppGreen,
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _enrolledClass.courseTitle,
                    style: const TextStyle(
                      color: kAppTextDark,
                      fontSize: 23,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 20),
                  _DetailRow(
                    label: 'Department',
                    value: _enrolledClass.department,
                  ),
                  _DetailRow(
                    label: 'Lecturer',
                    value: _enrolledClass.lecturerName,
                  ),
                  _DetailRow(
                    label: 'Programme',
                    value: _enrolledClass.programme,
                  ),
                  _DetailRow(
                    label: 'Level',
                    value: _enrolledClass.level.toString(),
                  ),
                  _DetailRow(
                    label: 'Semester',
                    value: _enrolledClass.semester,
                  ),
                  _DetailRow(
                    label: 'Academic year',
                    value: _enrolledClass.academicYear,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: kAppCardWhite,
                borderRadius: BorderRadius.circular(22),
                boxShadow: kCardShadow,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Attendance',
                    style: TextStyle(
                      color: kAppTextDark,
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    isOpen
                        ? 'Attendance is open now'
                        : scheduledSession != null
                            ? 'Upcoming session'
                            : 'No attendance session is open',
                    style: const TextStyle(
                      color: kAppTextDark,
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  if (isOpen) ...[
                    const SizedBox(height: 6),
                    Text(
                      '${activeSession!.topic} · ${activeSession.venue}',
                      style: const TextStyle(
                        color: kAppTextMuted,
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Closes ${_formatDate(activeSession.closesAt)}',
                      style: const TextStyle(
                        color: kAppTextMuted,
                        fontSize: 12,
                      ),
                    ),
                  ] else if (scheduledSession != null) ...[
                    const SizedBox(height: 6),
                    Text(
                      '${scheduledSession.topic} · ${scheduledSession.venue}',
                      style: const TextStyle(
                        color: kAppTextMuted,
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      _formatDate(scheduledSession.startsAt),
                      style: const TextStyle(
                        color: kAppTextMuted,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 22),
            if (isOpen)
              FilledButton.icon(
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => S6JoinSessionScreen(
                      api: widget.api,
                      enrolledClass: _enrolledClass,
                      studentIndex: widget.studentIndex,
                    ),
                  ),
                ),
                icon: const Icon(Icons.how_to_reg_rounded),
                label: const Text('Check in'),
                style: FilledButton.styleFrom(
                  backgroundColor: kAppGreen,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 15),
                ),
              )
            else
              const Text(
                'You can view this class at any time. Check-in becomes available when the lecturer opens attendance.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: kAppTextMuted,
                  fontSize: 13,
                  height: 1.4,
                ),
              ),
          ],
        ),
      ),
    ),
          ],
        ),
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  final String label;
  final String value;

  const _DetailRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 92,
            child: Text(
              label,
              style: const TextStyle(color: kAppTextMuted, fontSize: 12),
            ),
          ),
          Expanded(
            child: Text(
              value.isEmpty ? 'Not provided' : value,
              style: const TextStyle(
                color: kAppTextDark,
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
