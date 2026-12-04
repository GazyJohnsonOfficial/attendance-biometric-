import 'dart:async';
import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import '../widgets/floating_pill_nav.dart';
import 's5_photo_request_screen.dart';
import 's6_join_session_screen.dart';
import 'class_details_screen.dart';
import 'notifications_screen.dart';
import 's9_history_screen.dart';
import 's11_profile_screen.dart';

class S4MyClassesScreen extends StatefulWidget {
  final ApiService api;
  final String studentIndex;
  final StudentUser? user;

  const S4MyClassesScreen({
    super.key,
    required this.api,
    required this.studentIndex,
    this.user,
  });

  @override
  State<S4MyClassesScreen> createState() => _S4MyClassesScreenState();
}

class _S4MyClassesScreenState extends State<S4MyClassesScreen>
    with WidgetsBindingObserver {
  int _selectedTabIndex = 0;
  int _viewMode =
      0; // 0 = Summary (Image 1), 1 = My Space / Schedule (Image 4/5)
  List<EnrolledClass> _classes = [];
  List<AttendanceHistoryRecord> _records = [];
  List<PendingPhotoRequest> _pendingPhotoRequests = [];
  List<Map<String, dynamic>> _announcements = [];
  String? _announcementsError;
  int _attendedCount = 0;
  int _absentCount = 0;
  bool _isLoading = true;
  String? _loadError;
  Timer? _clockTimer;
  StreamSubscription<dynamic>? _pushSubscription;
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadData();
    _pushSubscription = widget.api.foregroundPushMessages.listen((message) {
      _loadData(showLoading: false);
      if (!mounted) return;
      final title = message.notification?.title;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            title?.trim().isNotEmpty == true
                ? title!
                : 'Rollcallgo has a classroom update.',
          ),
        ),
      );
    });
    _clockTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (!mounted) return;
      setState(() => _now = DateTime.now());
      _loadData(showLoading: false);
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _clockTimer?.cancel();
    _pushSubscription?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _loadData(showLoading: false);
    }
  }

  Future<void> _loadData({bool showLoading = true}) async {
    if (showLoading) {
      setState(() {
        _isLoading = true;
        _loadError = null;
      });
    }
    try {
      final summary = await widget.api.getMyClassesSummary();
      final history = await widget.api.getAttendanceHistory();
      var announcements = <Map<String, dynamic>>[];
      String? announcementsError;
      try {
        announcements = await widget.api.getInstitutionalAnnouncements();
      } catch (error) {
        announcementsError = error.toString().replaceAll('Exception: ', '');
      }
      final records = (history['records'] as List? ?? [])
          .map((r) => AttendanceHistoryRecord.fromJson(r))
          .toList();

      if (!mounted) return;
      setState(() {
        _classes = summary['classes'] as List<EnrolledClass>;
        _pendingPhotoRequests =
            summary['pendingPhotoRequests'] as List<PendingPhotoRequest>;
        _announcements = announcements;
        _announcementsError = announcementsError;
        _records = records;
        _attendedCount = records
            .where((r) => r.status == 'present' || r.status == 'late')
            .length;
        _absentCount = records.where((r) => r.status == 'absent').length;
        if (showLoading) _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      final message = e.toString().replaceAll('Exception: ', '');
      if (!showLoading) {
        debugPrint('Background student dashboard refresh failed: $message');
        return;
      }
      setState(() {
        _isLoading = false;
        _loadError = message;
      });
      showAppErrorDialog(
        context,
        title: 'Classes could not load',
        message: message,
        actionLabel: 'Try Again',
        barrierDismissible: false,
        onAction: _loadData,
      );
    }
  }

  Future<void> _openPhotoRequest(PendingPhotoRequest request) async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => S5PhotoRequestScreen(
          api: widget.api,
          studentIndex: widget.studentIndex,
          rosterStudentId: request.id,
          lecturerName: request.lecturerName,
          courseCode: request.courseCode,
          rosterEmail: request.rosterEmail,
        ),
      ),
    );
    if (mounted) _loadData();
  }

  AttendanceHistoryRecord? get _latestTodayRecord {
    final today = DateTime(_now.year, _now.month, _now.day);
    final todayRecords = _records.where((record) {
      final markedAt = (record.markedAt ?? record.date).toLocal();
      return markedAt.year == today.year &&
          markedAt.month == today.month &&
          markedAt.day == today.day;
    }).toList()
      ..sort((a, b) => (b.markedAt ?? b.date).compareTo(a.markedAt ?? a.date));
    return todayRecords.isEmpty ? null : todayRecords.first;
  }

  String _formatSessionStart(DateTime dateTime) {
    final local = dateTime.toLocal();
    final hour = local.hour.toString().padLeft(2, '0');
    final minute = local.minute.toString().padLeft(2, '0');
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
    return '${local.day} ${months[local.month - 1]} · $hour:$minute';
  }

  String _formatTime(DateTime dateTime) {
    final local = dateTime.toLocal();
    return '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}';
  }

  String _statusLabel(String status) {
    switch (status) {
      case 'present':
        return 'Present';
      case 'late':
        return 'Late';
      case 'absent':
        return 'Absent';
      case 'excused':
        return 'Excused';
      default:
        return 'In review';
    }
  }

  StudentUser? get _effectiveUser => widget.user ?? widget.api.currentUser;

  String get _fullName {
    final name = _effectiveUser?.fullName.trim() ?? '';
    return name.isNotEmpty ? name : 'Student ${widget.studentIndex}';
  }

  String get _dayLabel {
    const days = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday'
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
      'December'
    ];
    return '${days[_now.weekday - 1]}, ${_now.day} ${months[_now.month - 1]}';
  }

  String get _initials {
    final name = _effectiveUser?.fullName.trim() ?? '';
    if (name.isNotEmpty) {
      final parts = name.split(' ').where((p) => p.isNotEmpty).toList();
      if (parts.length >= 2) {
        return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
      }
      if (parts.isNotEmpty) {
        return parts[0][0].toUpperCase();
      }
    }
    return widget.studentIndex.length >= 2
        ? widget.studentIndex
            .substring(widget.studentIndex.length - 2)
            .toUpperCase()
        : 'ST';
  }

  EnrolledClass? get _openClass {
    for (final c in _classes) {
      if (c.activeSession != null && c.activeSession!.status == 'open') {
        return c;
      }
    }
    return null;
  }

  void _onNavTap(int index) {
    if (index == 1) {
      final target = _openClass;
      if (target != null) {
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => S6JoinSessionScreen(
              api: widget.api,
              enrolledClass: target,
              studentIndex: widget.studentIndex,
              onTabChanged: _onNavTap,
            ),
          ),
        );
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(_classes.isEmpty
                ? 'No classes enrolled yet to check in.'
                : 'No active attendance session is open right now.'),
          ),
        );
      }
      return;
    }
    if (index == 2) {
      setState(() => _selectedTabIndex = 1);
      return;
    }
    if (index == 3) {
      setState(() => _selectedTabIndex = 2);
      return;
    }
    setState(() => _selectedTabIndex = 0);
  }

  @override
  Widget build(BuildContext context) {
    if (_selectedTabIndex == 1) {
      return S9HistoryScreen(
        api: widget.api,
        studentIndex: widget.studentIndex,
        onTabChanged: _onNavTap,
      );
    }
    if (_selectedTabIndex == 2) {
      return S11ProfileScreen(
        api: widget.api,
        studentIndex: widget.studentIndex,
        user: _effectiveUser,
        onTabChanged: _onNavTap,
      );
    }

    final openCls = _openClass;
    final todayRecord = _latestTodayRecord;
    final scheduledClasses = _classes
        .where((cls) =>
            cls.scheduledSession != null &&
            cls.scheduledSession!.startsAt.isAfter(_now))
        .toList();

    return Scaffold(
      backgroundColor: kAppBg,
      extendBody: true,
      body: SafeArea(
        bottom: false,
        child: _isLoading
            ? const Center(child: CircularProgressIndicator(color: kAppGreen))
            : _loadError != null
                ? const SizedBox.expand()
                : RefreshIndicator(
                    color: kAppGreen,
                    onRefresh: () async => _loadData(),
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(20, 14, 20, 110),
                      children: [
                        // ── Top Bar (Exact Match Image 1 & 4) ────────────────────
                        Row(
                          children: [
                            if (_viewMode == 0) ...[
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      _dayLabel,
                                      style: const TextStyle(
                                        fontSize: 12.5,
                                        color: kAppTextMuted,
                                        fontWeight: FontWeight.w400,
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      'Welcome, $_fullName',
                                      style: const TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w700,
                                        color: kAppTextDark,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ] else ...[
                              // Grid icon button from Image 4
                              Container(
                                width: 44,
                                height: 44,
                                decoration: const BoxDecoration(
                                  color: kAppCardWhite,
                                  shape: BoxShape.circle,
                                  boxShadow: kCardShadow,
                                ),
                                child: const Icon(Icons.grid_view_rounded,
                                    size: 20, color: kAppTextDark),
                              ),
                              const Spacer(),
                            ],

                            // Right actions: Bell with red dot + Avatar
                            GestureDetector(
                              onTap: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => NotificationsScreen(
                                      announcements: _announcements,
                                      announcementError: _announcementsError,
                                      pendingPhotoRequests:
                                          _pendingPhotoRequests,
                                      onPhotoRequestTap: _openPhotoRequest,
                                    ),
                                  ),
                                );
                              },
                              child: Container(
                                width: 44,
                                height: 44,
                                decoration: const BoxDecoration(
                                  color: kAppCardWhite,
                                  shape: BoxShape.circle,
                                  boxShadow: kCardShadow,
                                ),
                                child: Stack(
                                  alignment: Alignment.center,
                                  children: [
                                    const Icon(Icons.notifications_none_rounded,
                                        color: kAppTextDark, size: 22),
                                    if (_pendingPhotoRequests.isNotEmpty ||
                                        _announcements.isNotEmpty)
                                      Positioned(
                                        right: 11,
                                        top: 11,
                                        child: Container(
                                          width: 8,
                                          height: 8,
                                          decoration: const BoxDecoration(
                                            color: Color(0xFFEF4444),
                                            shape: BoxShape.circle,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            CircleAvatar(
                              radius: 22,
                              backgroundColor: kAppGreen,
                              child: Text(
                                _initials,
                                style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 13),
                              ),
                            ),
                          ],
                        ),

                        const SizedBox(height: 22),

                        // ── Hero Heading (Exact Match Image 1 & 4) ────────────────
                        Text(
                          _viewMode == 0
                              ? "Today's\nSummary"
                              : 'Stay Updated on\nYour Schedule',
                          style: const TextStyle(
                            fontSize: 36,
                            fontWeight: FontWeight.w800,
                            color: kAppTextDark,
                            height: 1.12,
                            letterSpacing: -0.6,
                          ),
                        ),

                        const SizedBox(height: 20),

                        // ── Segmented Switcher (Image 4/5) ────────────────────────
                        Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(
                            color: kAppCardWhite,
                            borderRadius: BorderRadius.circular(32),
                            boxShadow: kCardShadow,
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: GestureDetector(
                                  onTap: () => setState(() => _viewMode = 0),
                                  child: AnimatedContainer(
                                    duration: const Duration(milliseconds: 180),
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 11),
                                    decoration: BoxDecoration(
                                      color: _viewMode == 0
                                          ? kAppGreen
                                          : Colors.transparent,
                                      borderRadius: BorderRadius.circular(28),
                                    ),
                                    child: Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(
                                          Icons.dashboard_outlined,
                                          size: 16,
                                          color: _viewMode == 0
                                              ? Colors.white
                                              : kAppTextDark,
                                        ),
                                        const SizedBox(width: 7),
                                        Text(
                                          'Summary',
                                          style: TextStyle(
                                            fontSize: 13,
                                            fontWeight: FontWeight.w600,
                                            color: _viewMode == 0
                                                ? Colors.white
                                                : kAppTextDark,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                              Expanded(
                                child: GestureDetector(
                                  onTap: () => setState(() => _viewMode = 1),
                                  child: AnimatedContainer(
                                    duration: const Duration(milliseconds: 180),
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 11),
                                    decoration: BoxDecoration(
                                      color: _viewMode == 1
                                          ? kAppTextDark
                                          : Colors.transparent,
                                      borderRadius: BorderRadius.circular(28),
                                    ),
                                    child: Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(
                                          Icons.calendar_today_outlined,
                                          size: 15,
                                          color: _viewMode == 1
                                              ? Colors.white
                                              : kAppTextDark,
                                        ),
                                        const SizedBox(width: 7),
                                        Text(
                                          'My Space',
                                          style: TextStyle(
                                            fontSize: 13,
                                            fontWeight: FontWeight.w600,
                                            color: _viewMode == 1
                                                ? Colors.white
                                                : kAppTextDark,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),

                        const SizedBox(height: 20),

                        if (_viewMode == 0) ...[
                          // ── Clock In / Clock Out Card (Exact Match Image 1) ──────
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 20, vertical: 16),
                            decoration: BoxDecoration(
                              color: kAppCardWhite,
                              borderRadius: BorderRadius.circular(22),
                              boxShadow: kCardShadow,
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      const Text('Latest Check-in',
                                          style: TextStyle(
                                              fontSize: 12,
                                              color: kAppTextMuted)),
                                      const SizedBox(height: 4),
                                      Text(
                                          todayRecord == null
                                              ? '--'
                                              : _formatTime(
                                                  todayRecord.markedAt ??
                                                      todayRecord.date),
                                          style: const TextStyle(
                                              fontSize: 18,
                                              fontWeight: FontWeight.w700,
                                              color: kAppTextDark)),
                                    ],
                                  ),
                                ),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      const Text("Today's Status",
                                          style: TextStyle(
                                              fontSize: 12,
                                              color: kAppTextMuted)),
                                      const SizedBox(height: 4),
                                      Text(
                                          todayRecord == null
                                              ? 'No check-in'
                                              : _statusLabel(
                                                  todayRecord.status),
                                          style: const TextStyle(
                                              fontSize: 18,
                                              fontWeight: FontWeight.w700,
                                              color: kAppTextDark)),
                                    ],
                                  ),
                                ),
                                GestureDetector(
                                  onTap: openCls != null
                                      ? () => Navigator.push(
                                            context,
                                            MaterialPageRoute(
                                              builder: (_) =>
                                                  S6JoinSessionScreen(
                                                api: widget.api,
                                                enrolledClass: openCls,
                                                studentIndex:
                                                    widget.studentIndex,
                                                onTabChanged: _onNavTap,
                                              ),
                                            ),
                                          )
                                      : null,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 20, vertical: 12),
                                    decoration: BoxDecoration(
                                      color: openCls != null
                                          ? kAppGreen
                                          : const Color(0xFFE5E7EB),
                                      borderRadius: BorderRadius.circular(26),
                                    ),
                                    child: Text(
                                      openCls != null
                                          ? 'Check In Now'
                                          : 'No Session',
                                      style: TextStyle(
                                        color: openCls != null
                                            ? Colors.white
                                            : kAppTextMuted,
                                        fontWeight: FontWeight.w700,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),

                          if (_pendingPhotoRequests.isNotEmpty) ...[
                            const SizedBox(height: 14),
                            GestureDetector(
                              onTap: () => _openPhotoRequest(
                                  _pendingPhotoRequests.first),
                              child: Container(
                                padding: const EdgeInsets.all(14),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFFEF3C7),
                                  borderRadius: BorderRadius.circular(16),
                                ),
                                child: const Row(
                                  children: [
                                    Icon(Icons.shield_outlined,
                                        color: Color(0xFFB45309), size: 22),
                                    SizedBox(width: 10),
                                    Expanded(
                                      child: Text(
                                        'Photo request pending — tap to review',
                                        style: TextStyle(
                                            fontWeight: FontWeight.w600,
                                            fontSize: 13,
                                            color: Color(0xFF92400E)),
                                      ),
                                    ),
                                    Icon(Icons.chevron_right,
                                        color: Color(0xFFB45309)),
                                  ],
                                ),
                              ),
                            ),
                          ],

                          if (_announcementsError != null) ...[
                            const SizedBox(height: 14),
                            Text(
                              'Announcements could not load: $_announcementsError',
                              style: const TextStyle(
                                color: Color(0xFFB91C1C),
                                fontSize: 12,
                              ),
                            ),
                          ],
                          if (_announcements.isNotEmpty) ...[
                            const SizedBox(height: 18),
                            const Row(
                              children: [
                                Icon(Icons.campaign_outlined,
                                    color: kAppGreen, size: 20),
                                SizedBox(width: 8),
                                Text(
                                  'Institutional announcements',
                                  style: TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700,
                                    color: kAppTextDark,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            ..._announcements.take(3).map((announcement) {
                              return Container(
                                margin: const EdgeInsets.only(bottom: 10),
                                padding: const EdgeInsets.all(14),
                                decoration: BoxDecoration(
                                  color: kAppCardWhite,
                                  borderRadius: BorderRadius.circular(16),
                                  boxShadow: kCardShadow,
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      announcement['title']?.toString() ?? '',
                                      style: const TextStyle(
                                        color: kAppTextDark,
                                        fontSize: 13,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    const SizedBox(height: 5),
                                    Text(
                                      announcement['message']?.toString() ?? '',
                                      style: const TextStyle(
                                        color: kAppTextMuted,
                                        fontSize: 12,
                                        height: 1.4,
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            }),
                          ],

                          const SizedBox(height: 24),

                          // ── Request Status Section (Exact Match Image 1) ────────
                          Row(
                            children: [
                              const Expanded(
                                child: Text(
                                  'Attendance Summary',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.w700,
                                      color: kAppTextDark),
                                ),
                              ),
                              GestureDetector(
                                onTap: () => _onNavTap(2),
                                child: const Text('See All',
                                    style: TextStyle(
                                        fontSize: 13,
                                        color: kAppTextMuted,
                                        fontWeight: FontWeight.w500)),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          Row(
                            children: [
                              _StatCard(
                                  label: 'Classes',
                                  value: _classes.length.toString()),
                              const SizedBox(width: 12),
                              _StatCard(
                                  label: 'Attended',
                                  value: _attendedCount.toString()),
                              const SizedBox(width: 12),
                              _StatCard(
                                  label: 'Absent',
                                  value: _absentCount.toString()),
                            ],
                          ),

                          const SizedBox(height: 26),

                          // ── Enrolled Classes ────────────────────────────────────
                          Row(
                            children: [
                              const Expanded(
                                child: Text(
                                  'My Classes',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.w700,
                                      color: kAppTextDark),
                                ),
                              ),
                              GestureDetector(
                                onTap: () => setState(() => _viewMode = 1),
                                child: const Text('See All',
                                    style: TextStyle(
                                        fontSize: 13,
                                        color: kAppTextMuted,
                                        fontWeight: FontWeight.w500)),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),

                          if (_classes.isEmpty)
                            _EmptyClassesCard()
                          else
                            ListView.separated(
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              itemCount: _classes.length,
                              separatorBuilder: (_, __) =>
                                  const SizedBox(height: 12),
                              itemBuilder: (context, index) {
                                final cls = _classes[index];
                                return _TaskCard(
                                  cls: cls,
                                  onTap: () => Navigator.push(
                                    context,
                                    MaterialPageRoute(
                                      builder: (_) => ClassDetailsScreen(
                                        api: widget.api,
                                        enrolledClass: cls,
                                        studentIndex: widget.studentIndex,
                                      ),
                                    ),
                                  ),
                                );
                              },
                            ),
                        ] else ...[
                          // ── My Space Schedule Overview (Exact Match Image 4/5) ──
                          const Text(
                            'First steps',
                            style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                                color: kAppTextDark),
                          ),
                          const SizedBox(height: 12),
                          _FirstStepCard(
                            icon: Icons.play_arrow_rounded,
                            title: openCls != null
                                ? 'Join session: ${openCls.courseCode}'
                                : 'Discover the app',
                            onTap: openCls != null
                                ? () => Navigator.push(
                                      context,
                                      MaterialPageRoute(
                                        builder: (_) => S6JoinSessionScreen(
                                          api: widget.api,
                                          enrolledClass: openCls,
                                          studentIndex: widget.studentIndex,
                                          onTabChanged: _onNavTap,
                                        ),
                                      ),
                                    )
                                : null,
                          ),
                          const SizedBox(height: 10),
                          _FirstStepCard(
                            icon: Icons.check_rounded,
                            title: 'My attendance records',
                            onTap: () => _onNavTap(2),
                          ),
                          const SizedBox(height: 24),
                          const Text(
                            'Overview',
                            style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                                color: kAppTextDark),
                          ),
                          const SizedBox(height: 12),
                          if (scheduledClasses.isNotEmpty)
                            ...scheduledClasses.map((cls) {
                              final session = cls.scheduledSession!;
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: Container(
                                  padding: const EdgeInsets.all(16),
                                  decoration: BoxDecoration(
                                    color: kAppCardWhite,
                                    borderRadius: BorderRadius.circular(16),
                                    boxShadow: kCardShadow,
                                  ),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.event_outlined,
                                          color: kAppGreen),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              '${cls.courseCode} · ${session.topic}',
                                              style: const TextStyle(
                                                fontWeight: FontWeight.w700,
                                                color: kAppTextDark,
                                              ),
                                            ),
                                            const SizedBox(height: 4),
                                            Text(
                                              '${_formatSessionStart(session.startsAt)} · ${session.venue}',
                                              style: const TextStyle(
                                                fontSize: 12,
                                                color: kAppTextMuted,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            })
                          else
                            Container(
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: kAppCardWhite,
                                borderRadius: BorderRadius.circular(16),
                                boxShadow: kCardShadow,
                              ),
                              child: const Text(
                                'No upcoming sessions have been scheduled.',
                                style: TextStyle(color: kAppTextMuted),
                              ),
                            ),
                          if (_pendingPhotoRequests.isNotEmpty) ...[
                            const SizedBox(height: 16),
                            const Text(
                              'Photo-release requests',
                              style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                                color: kAppTextDark,
                              ),
                            ),
                            const SizedBox(height: 10),
                            ..._pendingPhotoRequests.map((request) => Card(
                                  color: kAppCardWhite,
                                  elevation: 0,
                                  child: ListTile(
                                    leading: const Icon(
                                        Icons.assignment_ind_outlined),
                                    title: Text(
                                        '${request.courseCode} · ${request.courseTitle}'),
                                    subtitle: Text(request.lecturerName),
                                    trailing:
                                        const Icon(Icons.chevron_right_rounded),
                                    onTap: () => _openPhotoRequest(request),
                                  ),
                                )),
                          ],
                        ],
                      ],
                    ),
                  ),
      ),
      bottomNavigationBar: FloatingPillNav(
        currentIndex: 0,
        onTap: _onNavTap,
      ),
    );
  }
}

// ── Stat Card (Image 1: Request Status) ───────────────────────────────────────
class _StatCard extends StatelessWidget {
  final String label;
  final String value;
  const _StatCard({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 8),
        decoration: BoxDecoration(
          color: kAppCardWhite,
          borderRadius: BorderRadius.circular(18),
          boxShadow: kCardShadow,
        ),
        child: Column(
          children: [
            Text(
              value,
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: kAppGreen,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w500,
                color: kAppTextMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Task Grid Card (Exact Match Image 1) ─────────────────────────────────────
class _TaskCard extends StatelessWidget {
  final EnrolledClass cls;
  final VoidCallback? onTap;
  const _TaskCard({required this.cls, this.onTap});

  @override
  Widget build(BuildContext context) {
    final isOpen =
        cls.activeSession != null && cls.activeSession!.status == 'open';

    return Container(
      decoration: BoxDecoration(
        color: kAppCardWhite,
        borderRadius: BorderRadius.circular(20),
        boxShadow: kCardShadow,
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: isOpen
                        ? const Color(0xFFFEF3C7)
                        : const Color(0xFFF3F4F6),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Icon(
                    isOpen
                        ? Icons.laptop_chromebook_rounded
                        : Icons.menu_book_rounded,
                    color: isOpen ? const Color(0xFFD97706) : kAppTextDark,
                    size: 21,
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
                              cls.courseCode,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: kAppGreen,
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: isOpen
                                  ? const Color(0xFFFEF3C7)
                                  : const Color(0xFFF3F4F6),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Text(
                              isOpen
                                  ? 'Open now'
                                  : cls.scheduledSession != null
                                      ? 'Upcoming'
                                      : 'No session',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w600,
                                color: isOpen
                                    ? const Color(0xFFD97706)
                                    : kAppTextMuted,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 5),
                      Text(
                        cls.courseTitle,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: kAppTextDark,
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                          height: 1.25,
                        ),
                      ),
                      const SizedBox(height: 10),
                      _ClassCardDetail(
                        icon: Icons.person_outline_rounded,
                        label: cls.lecturerName.isEmpty
                            ? 'Lecturer not listed'
                            : cls.lecturerName,
                      ),
                      const SizedBox(height: 6),
                      _ClassCardDetail(
                        icon: Icons.account_balance_outlined,
                        label: cls.department.isEmpty
                            ? 'Department not provided'
                            : cls.department,
                      ),
                      const SizedBox(height: 8),
                      _ClassCardDetail(
                        icon: Icons.calendar_month_outlined,
                        label: cls.academicYear.isEmpty
                            ? 'Academic year not provided'
                            : 'Academic year: ${cls.academicYear}',
                      ),
                      const SizedBox(height: 6),
                      _ClassCardDetail(
                        icon: Icons.school_outlined,
                        label: '${cls.semester} · Level ${cls.level}',
                      ),
                      if (isOpen) ...[
                        const SizedBox(height: 6),
                        _ClassCardDetail(
                          icon: Icons.location_on_outlined,
                          label: cls.activeSession!.venue,
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                const Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: Icon(
                    Icons.chevron_right_rounded,
                    size: 20,
                    color: kAppTextMuted,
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

class _ClassCardDetail extends StatelessWidget {
  final IconData icon;
  final String label;

  const _ClassCardDetail({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 14, color: kAppTextMuted),
        const SizedBox(width: 5),
        Expanded(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              color: kAppTextMuted,
              fontSize: 11.5,
              height: 1.2,
            ),
          ),
        ),
      ],
    );
  }
}

// ── First Steps Row Card (Image 4) ───────────────────────────────────────────
class _FirstStepCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final VoidCallback? onTap;
  const _FirstStepCard({required this.icon, required this.title, this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        decoration: BoxDecoration(
          color: kAppCardWhite,
          borderRadius: BorderRadius.circular(18),
          boxShadow: kCardShadow,
        ),
        child: Row(
          children: [
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: const Color(0xFFF3F4F6),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, size: 18, color: kAppTextDark),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Text(
                title,
                style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: kAppTextDark),
              ),
            ),
            Container(
              width: 28,
              height: 28,
              decoration: const BoxDecoration(
                color: Color(0xFFF3F4F6),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.close_rounded,
                  size: 14, color: kAppTextMuted),
            ),
          ],
        ),
      ),
    );
  }
}

class _EmptyClassesCard extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: kAppCardWhite,
        borderRadius: BorderRadius.circular(20),
        boxShadow: kCardShadow,
      ),
      child: const Column(
        children: [
          Icon(Icons.menu_book_outlined, size: 44, color: kAppTextMuted),
          SizedBox(height: 10),
          Text('No classes yet',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
          SizedBox(height: 6),
          Text(
            'Classes appear here when a lecturer adds your matching name and index number to a roster. Check that your index number is typed correctly, including O and 0.',
            textAlign: TextAlign.center,
            style: TextStyle(color: kAppTextMuted, fontSize: 13, height: 1.4),
          ),
        ],
      ),
    );
  }
}
