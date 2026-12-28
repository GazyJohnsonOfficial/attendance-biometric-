import 'dart:async';
import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../services/app_update_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import '../widgets/floating_pill_nav.dart';
import '../widgets/in_app_update_dialog.dart';
import '../widgets/rollcall_page_loader.dart';
import 's5_photo_request_screen.dart';
import 's6_join_session_screen.dart';
import 'class_details_screen.dart';
import 'notifications_screen.dart';
import 's1_login_screen.dart';
import 's9_history_screen.dart';
import 's11_profile_screen.dart';
import 'student_courses_screen.dart';
import 'student_home_view.dart';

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
  int _viewMode = 2;
  List<EnrolledClass> _classes = [];
  List<AttendanceHistoryRecord> _records = [];
  List<PendingPhotoRequest> _pendingPhotoRequests = [];
  List<Map<String, dynamic>> _announcements = [];
  String? _announcementsError;
  int _attendedCount = 0;
  int _absentCount = 0;
  String _currentSemester = '';
  String _currentAcademicYear = '';
  String _studentDepartment = '';
  bool _isLoading = true;
  String? _loadError;
  Timer? _clockTimer;
  StreamSubscription<dynamic>? _pushSubscription;
  StreamSubscription<Map<String, dynamic>>? _wsSubscription;
  DateTime _now = DateTime.now();
  int? _promptedUpdateBuild;
  bool _checkingForUpdate = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadData();
    unawaited(_checkForAppUpdate());
    widget.api.ensureRealtimeConnected();
    _wsSubscription = widget.api.realtimeEvents.listen((event) {
      if (!mounted) return;
      if (event['event'] == 'app_update_available') {
        unawaited(_checkForAppUpdate(forceShowModal: true));
        return;
      }
      if (event['event'] != 'connected') {
        _loadData(showLoading: false);
      }
    });
    unawaited(widget.api.restoreSession());
    _pushSubscription = widget.api.foregroundPushMessages.listen((message) {
      _loadData(showLoading: false);
      if (!mounted) return;
      final title = message.notification?.title;
      showAppToast(
        context,
        type: AppPopupType.info,
        title: 'Classroom Update',
        message: title?.trim().isNotEmpty == true
            ? title!
            : 'Rollcallgo has a new classroom update.',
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
    _wsSubscription?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _loadData(showLoading: false);
      unawaited(_checkForAppUpdate());
    }
  }

  Future<void> _checkForAppUpdate({bool forceShowModal = false}) async {
    if (_checkingForUpdate) return;
    _checkingForUpdate = true;
    try {
      final release = await AppUpdateService.checkForAvailableUpdate(widget.api);
      if (!mounted || release == null) return;
      if (!forceShowModal && _promptedUpdateBuild == release.buildNumber) {
        return;
      }
      _promptedUpdateBuild = release.buildNumber;
      await showInAppUpdateDialog(context, release: release);
    } finally {
      _checkingForUpdate = false;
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
        _currentSemester = (summary['currentSemester'] ?? '') as String;
        _currentAcademicYear =
            (summary['currentAcademicYear'] ?? '') as String;
        _studentDepartment = (summary['studentDepartment'] ?? '') as String;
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
    } on ApiAuthenticationException {
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => S1LoginScreen(api: widget.api),
        ),
      );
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
        title: 'Courses could not load',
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
      setState(() => _selectedTabIndex = 1);
      return;
    }
    if (index == 2) {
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
        showAppPopup(
          context,
          type: AppPopupType.info,
          title: _classes.isEmpty
              ? 'No Courses Enrolled Yet'
              : 'No Active Session Open',
          message: _classes.isEmpty
              ? 'You are not enrolled in any course yet. Once your lecturer adds your index number to a roster, your courses will appear here.'
              : 'None of your enrolled courses have an open check-in session right now.',
          actionLabel: 'Got it',
        );
      }
      return;
    }
    if (index == 3) {
      setState(() => _selectedTabIndex = 2);
      return;
    }
    if (index == 4) {
      setState(() => _selectedTabIndex = 3);
      return;
    }
    setState(() => _selectedTabIndex = 0);
  }

  @override
  Widget build(BuildContext context) {
    final Widget activeTab = _buildTabScreen();
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 240),
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      transitionBuilder: (child, animation) {
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(
            position: Tween<Offset>(
              begin: const Offset(0.02, 0.0),
              end: Offset.zero,
            ).animate(
              CurvedAnimation(parent: animation, curve: Curves.easeOutCubic),
            ),
            child: child,
          ),
        );
      },
      child: KeyedSubtree(
        key: ValueKey('main-tab-$_selectedTabIndex-$_viewMode'),
        child: activeTab,
      ),
    );
  }

  Widget _buildTabScreen() {
    if (_selectedTabIndex == 1) {
      return StudentCoursesScreen(
        studentIndex: widget.studentIndex,
        department:
            _studentDepartment.isNotEmpty
                ? _studentDepartment
                : (_effectiveUser?.department ?? ''),
        currentSemester: _currentSemester,
        currentAcademicYear: _currentAcademicYear,
        classes: _classes,
        isLoading: _isLoading,
        onRefresh: _loadData,
        onTabChanged: _onNavTap,
        onClassTap: (cls) => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => ClassDetailsScreen(
              api: widget.api,
              enrolledClass: cls,
              studentIndex: widget.studentIndex,
            ),
          ),
        ),
        onCheckInTap: (cls) => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => S6JoinSessionScreen(
              api: widget.api,
              enrolledClass: cls,
              studentIndex: widget.studentIndex,
              onTabChanged: _onNavTap,
            ),
          ),
        ),
      );
    }
    if (_selectedTabIndex == 2) {
      return S9HistoryScreen(
        api: widget.api,
        studentIndex: widget.studentIndex,
        onTabChanged: _onNavTap,
      );
    }
    if (_selectedTabIndex == 3) {
      return S11ProfileScreen(
        api: widget.api,
        studentIndex: widget.studentIndex,
        user: _effectiveUser,
        onTabChanged: _onNavTap,
      );
    }

    if (_viewMode == 2) {
      return StudentHomeView(
        greetingName: _fullName.split(' ').first,
        initials: _initials,
        currentSemester: _currentSemester,
        currentAcademicYear: _currentAcademicYear,
        studentDepartment: _studentDepartment.isNotEmpty
            ? _studentDepartment
            : (_effectiveUser?.department ?? ''),
        classes: _classes,
        attendedCount: _attendedCount,
        absentCount: _absentCount,
        latestTodayRecord: _latestTodayRecord,
        pendingPhotoRequests: _pendingPhotoRequests,
        announcements: _announcements,
        announcementsError: _announcementsError,
        isLoading: _isLoading,
        onRefresh: _loadData,
        onNotificationsTap: () => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => NotificationsScreen(
              api: widget.api,
              announcements: _announcements,
              announcementError: _announcementsError,
              pendingPhotoRequests: _pendingPhotoRequests,
              onPhotoRequestTap: _openPhotoRequest,
              classes: _classes,
              studentIndex: widget.studentIndex,
            ),
          ),
        ),
        onPhotoRequestTap: _openPhotoRequest,
        onTabChanged: _onNavTap,
        onClassTap: (cls) => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => ClassDetailsScreen(
              api: widget.api,
              enrolledClass: cls,
              studentIndex: widget.studentIndex,
            ),
          ),
        ),
        onCheckInTap: (cls) => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => S6JoinSessionScreen(
              api: widget.api,
              enrolledClass: cls,
              studentIndex: widget.studentIndex,
              onTabChanged: _onNavTap,
            ),
          ),
        ),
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
      backgroundColor: kAppDeepNavy,
      extendBody: true,
      body: SafeArea(
        bottom: false,
        child: _isLoading
            ? const RollcallPageLoader(type: RollcallSkeletonType.home)
            : _loadError != null
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: AppErrorState(
                        title: 'Classes could not load',
                        message: _loadError!,
                        actionLabel: 'Try Again',
                        onAction: () => _loadData(),
                      ),
                    ),
                  )
                : RefreshIndicator(
                    color: kAppRollcallOrange,
                    onRefresh: () async => _loadData(),
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(20, 14, 20, 110),
                      children: [
                        // ── Top Bar (Updated with new theme) ────────────────────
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
                                        color: Colors.white70,
                                        fontWeight: FontWeight.w400,
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      'Welcome, $_fullName',
                                      style: const TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w700,
                                        color: Colors.white,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ] else ...[
                              // Grid icon button
                              Container(
                                width: 44,
                                height: 44,
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.16),
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                      color:
                                          Colors.white.withValues(alpha: 0.26)),
                                ),
                                child: const Icon(Icons.grid_view_rounded,
                                    size: 20, color: Colors.white),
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
                                      api: widget.api,
                                      announcements: _announcements,
                                      announcementError: _announcementsError,
                                      pendingPhotoRequests:
                                          _pendingPhotoRequests,
                                      onPhotoRequestTap: _openPhotoRequest,
                                      classes: _classes,
                                      studentIndex: widget.studentIndex,
                                    ),
                                  ),
                                );
                              },
                              child: Container(
                                width: 44,
                                height: 44,
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.16),
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                      color:
                                          Colors.white.withValues(alpha: 0.26)),
                                ),
                                child: Icon(
                                  (_pendingPhotoRequests.isNotEmpty ||
                                          _announcements.isNotEmpty)
                                      ? Icons.notifications_active_rounded
                                      : Icons.notifications_none_rounded,
                                  color: (_pendingPhotoRequests.isNotEmpty ||
                                          _announcements.isNotEmpty)
                                      ? kAppRollcallOrange
                                      : Colors.white,
                                  size: 22,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            CircleAvatar(
                              radius: 22,
                              backgroundColor: kAppRoyalBlue,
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

                        // ── Hero Heading (Updated with new theme) ────────────────
                        Text(
                          _viewMode == 0
                              ? "Today's\nSummary"
                              : 'Stay Updated on\nYour Schedule',
                          style: const TextStyle(
                            fontSize: 36,
                            fontWeight: FontWeight.w800,
                            color: Colors.white,
                            height: 1.12,
                            letterSpacing: -0.6,
                          ),
                        ),

                        const SizedBox(height: 20),

                        // ── Segmented Switcher (Updated with new theme) ────────────────
                        Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(32),
                            border: Border.all(
                                color: Colors.white.withValues(alpha: 0.26)),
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
                                          ? kAppRoyalBlue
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
                                              : Colors.white70,
                                        ),
                                        const SizedBox(width: 7),
                                        Text(
                                          'Summary',
                                          style: TextStyle(
                                            fontSize: 13,
                                            fontWeight: FontWeight.w600,
                                            color: _viewMode == 0
                                                ? Colors.white
                                                : Colors.white70,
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
                                          ? kAppRoyalBlue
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
                                              : Colors.white70,
                                        ),
                                        const SizedBox(width: 7),
                                        Text(
                                          'My Space',
                                          style: TextStyle(
                                            fontSize: 13,
                                            fontWeight: FontWeight.w600,
                                            color: _viewMode == 1
                                                ? Colors.white
                                                : Colors.white70,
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
                          // ── Clock In / Clock Out Card (Updated with new theme) ──────
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 20, vertical: 16),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.16),
                              borderRadius: BorderRadius.circular(22),
                              border: Border.all(
                                  color: Colors.white.withValues(alpha: 0.26)),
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
                                              color: Colors.white70)),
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
                                              color: Colors.white)),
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
                                              color: Colors.white70)),
                                      const SizedBox(height: 4),
                                      Text(
                                          todayRecord == null
                                              ? 'No check-in'
                                              : _statusLabel(
                                                  todayRecord.status),
                                          style: const TextStyle(
                                              fontSize: 18,
                                              fontWeight: FontWeight.w700,
                                              color: Colors.white)),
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
                                          ? kAppRoyalBlue
                                          : Colors.white
                                              .withValues(alpha: 0.16),
                                      borderRadius: BorderRadius.circular(26),
                                      border: Border.all(
                                        color: openCls != null
                                            ? Colors.transparent
                                            : Colors.white
                                                .withValues(alpha: 0.26),
                                      ),
                                    ),
                                    child: Text(
                                      openCls != null
                                          ? 'Check In Now'
                                          : 'No Session',
                                      style: TextStyle(
                                        color: openCls != null
                                            ? Colors.white
                                            : Colors.white70,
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
                                  color:
                                      kAppRollcallOrange.withValues(alpha: 0.2),
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                      color: kAppRollcallOrange.withValues(
                                          alpha: 0.5)),
                                ),
                                child: const Row(
                                  children: [
                                    Icon(Icons.shield_outlined,
                                        color: kAppRollcallOrange, size: 22),
                                    SizedBox(width: 10),
                                    Expanded(
                                      child: Text(
                                        'Photo request pending — tap to review',
                                        style: TextStyle(
                                            fontWeight: FontWeight.w600,
                                            fontSize: 13,
                                            color: Colors.white),
                                      ),
                                    ),
                                    Icon(Icons.chevron_right,
                                        color: kAppRollcallOrange),
                                  ],
                                ),
                              ),
                            ),
                          ],

                          if (_announcementsError != null) ...[
                            const SizedBox(height: 14),
                            AppErrorState(
                              title: 'Announcements could not load',
                              message: _announcementsError!,
                              actionLabel: 'Got it',
                              onAction: () => setState(
                                () => _announcementsError = null,
                              ),
                            ),
                          ],
                          if (_announcements.isNotEmpty) ...[
                            const SizedBox(height: 18),
                            const Row(
                              children: [
                                Icon(Icons.campaign_outlined,
                                    color: kAppRollcallOrange, size: 20),
                                SizedBox(width: 8),
                                Text(
                                  'Institutional announcements',
                                  style: TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700,
                                    color: Colors.white,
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
                                  color: Colors.white.withValues(alpha: 0.16),
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                      color:
                                          Colors.white.withValues(alpha: 0.26)),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      announcement['title']?.toString() ?? '',
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 13,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    const SizedBox(height: 5),
                                    Text(
                                      announcement['message']?.toString() ?? '',
                                      style: const TextStyle(
                                        color: Colors.white70,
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

                          // ── Request Status Section (Updated with new theme) ────────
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
                                      color: Colors.white),
                                ),
                              ),
                              GestureDetector(
                                onTap: () => _onNavTap(2),
                                child: const Text('See All',
                                    style: TextStyle(
                                        fontSize: 13,
                                        color: Colors.white70,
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

                          // ── Enrolled Classes (Updated with new theme) ────────────────────────────────────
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
                                      color: Colors.white),
                                ),
                              ),
                              GestureDetector(
                                onTap: () => setState(() => _viewMode = 1),
                                child: const Text('See All',
                                    style: TextStyle(
                                        fontSize: 13,
                                        color: Colors.white70,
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
                          // ── My Space Schedule Overview (Updated with new theme) ──
                          const Text(
                            'First steps',
                            style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                                color: Colors.white),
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
                                color: Colors.white),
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
                                    color: Colors.white.withValues(alpha: 0.16),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                        color: Colors.white
                                            .withValues(alpha: 0.26)),
                                  ),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.event_outlined,
                                          color: kAppRollcallOrange),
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
                                                color: Colors.white,
                                              ),
                                            ),
                                            const SizedBox(height: 4),
                                            Text(
                                              '${_formatSessionStart(session.startsAt)} · ${session.venue}',
                                              style: const TextStyle(
                                                fontSize: 12,
                                                color: Colors.white70,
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
                                color: Colors.white.withValues(alpha: 0.16),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                    color:
                                        Colors.white.withValues(alpha: 0.26)),
                              ),
                              child: const Text(
                                'No upcoming sessions have been scheduled.',
                                style: TextStyle(color: Colors.white70),
                              ),
                            ),
                          if (_pendingPhotoRequests.isNotEmpty) ...[
                            const SizedBox(height: 16),
                            const Text(
                              'Photo-release requests',
                              style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                                color: Colors.white,
                              ),
                            ),
                            const SizedBox(height: 10),
                            ..._pendingPhotoRequests.map((request) => Card(
                                  color: Colors.white.withValues(alpha: 0.16),
                                  elevation: 0,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16),
                                    side: BorderSide(
                                        color: Colors.white
                                            .withValues(alpha: 0.26)),
                                  ),
                                  child: ListTile(
                                    leading: const Icon(
                                        Icons.assignment_ind_outlined,
                                        color: Colors.white),
                                    title: Text(
                                        '${request.courseCode} · ${request.courseTitle}',
                                        style: const TextStyle(
                                            color: Colors.white)),
                                    subtitle: Text(request.lecturerName,
                                        style: const TextStyle(
                                            color: Colors.white70)),
                                    trailing: const Icon(
                                        Icons.chevron_right_rounded,
                                        color: Colors.white70),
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

// ── Stat Card (Updated with new theme) ───────────────────────────────────────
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
          color: Colors.white.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: Colors.white.withValues(alpha: 0.26)),
        ),
        child: Column(
          children: [
            Text(
              value,
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: kAppRollcallOrange,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w500,
                color: Colors.white70,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Task Grid Card (Updated with new theme) ─────────────────────────────────────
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
        color: Colors.white.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withValues(alpha: 0.26)),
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
                        ? kAppRollcallOrange.withValues(alpha: 0.3)
                        : Colors.white.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Icon(
                    isOpen
                        ? Icons.laptop_chromebook_rounded
                        : Icons.menu_book_rounded,
                    color: isOpen ? kAppRollcallOrange : Colors.white,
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
                                color: kAppRollcallOrange,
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
                                  ? kAppRollcallOrange.withValues(alpha: 0.3)
                                  : Colors.white.withValues(alpha: 0.1),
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
                                    ? kAppRollcallOrange
                                    : Colors.white70,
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
                          color: Colors.white,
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
        Icon(icon, size: 14, color: Colors.white70),
        const SizedBox(width: 5),
        Expanded(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              color: Colors.white70,
              fontSize: 11.5,
              height: 1.2,
            ),
          ),
        ),
      ],
    );
  }
}

// ── First Steps Row Card (Updated with new theme) ───────────────────────────────────────────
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
          color: Colors.white.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: Colors.white.withValues(alpha: 0.26)),
        ),
        child: Row(
          children: [
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, size: 18, color: Colors.white),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Text(
                title,
                style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: Colors.white),
              ),
            ),
            Container(
              width: 28,
              height: 28,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.1),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.chevron_right_rounded,
                  size: 14, color: Colors.white70),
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
        color: Colors.white.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withValues(alpha: 0.26)),
      ),
      child: const Column(
        children: [
          Icon(Icons.menu_book_outlined, size: 44, color: Colors.white70),
          SizedBox(height: 10),
          Text('No classes yet',
              style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 15,
                  color: Colors.white)),
          SizedBox(height: 6),
          Text(
            'Classes appear here when a lecturer adds your matching name and index number to a roster. Check that your index number is typed correctly, including O and 0.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.white70, fontSize: 13, height: 1.4),
          ),
        ],
      ),
    );
  }
}
