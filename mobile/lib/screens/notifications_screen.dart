import 'dart:async';
import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import 'class_details_screen.dart';
import 's6_join_session_screen.dart';

class NotificationsScreen extends StatefulWidget {
  final ApiService? api;
  final List<Map<String, dynamic>> announcements;
  final String? announcementError;
  final List<PendingPhotoRequest> pendingPhotoRequests;
  final ValueChanged<PendingPhotoRequest> onPhotoRequestTap;
  final List<EnrolledClass> classes;
  final String studentIndex;

  const NotificationsScreen({
    super.key,
    this.api,
    required this.announcements,
    required this.announcementError,
    required this.pendingPhotoRequests,
    required this.onPhotoRequestTap,
    this.classes = const [],
    this.studentIndex = '',
  });

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen>
    with WidgetsBindingObserver {
  late List<Map<String, dynamic>> _announcements;
  String? _announcementError;
  late List<PendingPhotoRequest> _pendingPhotoRequests;
  late List<EnrolledClass> _classes;
  bool _isRefreshing = false;
  DateTime _lastSynced = DateTime.now();
  Timer? _liveTimer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _announcements = List<Map<String, dynamic>>.from(widget.announcements);
    _announcementError = widget.announcementError;
    _pendingPhotoRequests =
        List<PendingPhotoRequest>.from(widget.pendingPhotoRequests);
    _classes = List<EnrolledClass>.from(widget.classes);

    if (widget.api != null) {
      _liveTimer = Timer.periodic(
        const Duration(seconds: 15),
        (_) => _refreshLive(silent: true),
      );
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _liveTimer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && widget.api != null) {
      _refreshLive(silent: true);
    }
  }

  Future<void> _refreshLive({bool silent = false}) async {
    final api = widget.api;
    if (api == null) return;
    if (!silent) {
      setState(() => _isRefreshing = true);
    }
    try {
      final results = await Future.wait<dynamic>([
        api.getInstitutionalAnnouncements(),
        api.getMyClassesSummary(),
      ]);
      if (!mounted) return;
      final announcements = results[0] as List<Map<String, dynamic>>;
      final summary = results[1] as Map<String, dynamic>;
      final pending =
          (summary['pendingPhotoRequests'] as List<PendingPhotoRequest>?) ?? [];
      final updatedClasses = summary['classes'] as List<EnrolledClass>?;
      setState(() {
        _announcements = announcements;
        _announcementError = null;
        _pendingPhotoRequests = pending;
        if (updatedClasses != null) {
          _classes = updatedClasses;
        }
        _lastSynced = DateTime.now();
        _isRefreshing = false;
      });
    } catch (e) {
      if (!mounted) return;
      if (!silent) {
        setState(() {
          _announcementError = e.toString().replaceAll('Exception: ', '');
          _isRefreshing = false;
        });
      }
    }
  }

  EnrolledClass? _findClassForAnnouncement(Map<String, dynamic> announcement) {
    final classId = announcement['classId']?.toString().trim() ?? '';
    final courseCode = announcement['courseCode']?.toString().trim() ?? '';
    for (final cls in _classes) {
      if (classId.isNotEmpty && cls.id == classId) return cls;
      if (courseCode.isNotEmpty && cls.courseCode == courseCode) return cls;
    }
    return null;
  }

  String _formatSessionTime(String? value) {
    final date = DateTime.tryParse(value ?? '');
    if (date == null) return '';
    final local = date.toLocal();
    final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
    final min = local.minute.toString().padLeft(2, '0');
    final suffix = local.hour < 12 ? 'AM' : 'PM';
    return '${local.day}/${local.month} · $hour:$min $suffix';
  }

  void _openAnnouncementTarget(Map<String, dynamic> announcement) {
    final api = widget.api;
    if (api == null) return;
    final cls = _findClassForAnnouncement(announcement);
    if (cls == null) return;
    final category = announcement['category']?.toString() ?? '';
    final isOpen = cls.activeSession?.status == 'open' &&
        category != 'cancelled' &&
        (announcement['sessionStatus']?.toString() == 'open' ||
            category == 'attendance_open' ||
            category == 'attendance_alert');
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => isOpen
            ? S6JoinSessionScreen(
                api: api,
                enrolledClass: cls,
                studentIndex: widget.studentIndex,
              )
            : ClassDetailsScreen(
                api: api,
                enrolledClass: cls,
                studentIndex: widget.studentIndex,
              ),
      ),
    );
  }

  String _formatRelative(String? value) {
    final date = DateTime.tryParse(value ?? '');
    if (date == null) return '';
    final diff = DateTime.now().difference(date.toLocal());
    if (diff.inMinutes < 1) return 'Just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    final local = date.toLocal();
    return '${local.day}/${local.month}/${local.year}';
  }

  @override
  Widget build(BuildContext context) {
    final hasNotifications =
        _announcements.isNotEmpty || _pendingPhotoRequests.isNotEmpty;
    final syncLabel =
        '${_lastSynced.hour.toString().padLeft(2, '0')}:${_lastSynced.minute.toString().padLeft(2, '0')}';

    return Scaffold(
      backgroundColor: kAppBg,
      body: SafeArea(
        child: Column(
          children: [
            // Custom Top Bar
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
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
                      child: const Icon(Icons.chevron_left_rounded,
                          size: 26, color: kAppTextDark),
                    ),
                  ),
                  const Expanded(
                    child: Text(
                      'Notifications',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 18,
                        color: kAppDeepNavy,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: const Color(0xFFEFF6FF),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: const Color(0xFFBFDBFE)),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 7,
                          height: 7,
                          decoration: const BoxDecoration(
                            color: Color(0xFF10B981),
                            shape: BoxShape.circle,
                          ),
                        ),
                        const SizedBox(width: 5),
                        Text(
                          widget.api != null ? 'Live · $syncLabel' : 'Inbox',
                          style: const TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w700,
                            color: kAppRoyalBlue,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            if (_isRefreshing)
              const LinearProgressIndicator(
                minHeight: 2,
                color: kAppRoyalBlue,
                backgroundColor: Color(0xFFEFF6FF),
              ),

            Expanded(
              child: RefreshIndicator(
                color: kAppRoyalBlue,
                onRefresh: _refreshLive,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
                  children: [
                    if (_announcementError != null) ...[
                      AppErrorState(
                        title: 'Announcements could not load',
                        message: _announcementError!,
                        actionLabel: widget.api != null ? 'Try Again' : 'Got it',
                        onAction: () {
                          if (widget.api != null) {
                            _refreshLive();
                          } else {
                            Navigator.of(context).maybePop();
                          }
                        },
                      ),
                      const SizedBox(height: 16),
                    ],

                    if (_pendingPhotoRequests.isNotEmpty) ...[
                      const Padding(
                        padding: EdgeInsets.only(left: 4, bottom: 10),
                        child: Text(
                          'ACTION REQUIRED',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            color: kAppRollcallOrange,
                            letterSpacing: 0.8,
                          ),
                        ),
                      ),
                      for (final request in _pendingPhotoRequests)
                        Container(
                          margin: const EdgeInsets.only(bottom: 12),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: kAppRollcallOrange.withValues(alpha: 0.45),
                            ),
                            boxShadow: kCardShadow,
                          ),
                          child: ListTile(
                            contentPadding: const EdgeInsets.symmetric(
                                horizontal: 16, vertical: 8),
                            leading: Container(
                              width: 44,
                              height: 44,
                              decoration: BoxDecoration(
                                color: const Color(0xFFFEF3C7),
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: const Icon(
                                Icons.photo_camera_back_outlined,
                                color: Color(0xFFB45309),
                              ),
                            ),
                            title: Text(
                              'Photo update · ${request.courseCode}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 14,
                                color: kAppDeepNavy,
                              ),
                            ),
                            subtitle: Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(
                                '${request.lecturerName} requested to view your registration photo.',
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  color: kAppTextMuted,
                                  height: 1.4,
                                ),
                              ),
                            ),
                            trailing: const Icon(Icons.chevron_right_rounded,
                                color: kAppDeepNavy),
                            onTap: () => widget.onPhotoRequestTap(request),
                          ),
                        ),
                      const SizedBox(height: 8),
                    ],

                    if (_announcements.isNotEmpty) ...[
                      const Padding(
                        padding: EdgeInsets.only(left: 4, bottom: 10),
                        child: Text(
                          'COURSE & CLASS ANNOUNCEMENTS',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            color: kAppTextMuted,
                            letterSpacing: 0.8,
                          ),
                        ),
                      ),
                      for (final announcement in _announcements)
                        _buildAnnouncementCard(announcement),
                    ],

                    if (!hasNotifications && _announcementError == null)
                      Padding(
                        padding: const EdgeInsets.only(top: 72),
                        child: Container(
                          padding: const EdgeInsets.all(28),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(24),
                            border: Border.all(color: const Color(0xFFE2E8F0)),
                            boxShadow: kCardShadow,
                          ),
                          child: const Column(
                            children: [
                              CircleAvatar(
                                radius: 28,
                                backgroundColor: Color(0xFFEFF6FF),
                                child: Icon(
                                  Icons.notifications_none_rounded,
                                  size: 28,
                                  color: kAppRoyalBlue,
                                ),
                              ),
                              SizedBox(height: 14),
                              Text(
                                'You’re all caught up',
                                style: TextStyle(
                                  color: kAppDeepNavy,
                                  fontSize: 17,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              SizedBox(height: 6),
                              Text(
                                'Session alerts, lecturer announcements, and photo requests appear here in real time.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  color: kAppTextMuted,
                                  fontSize: 13,
                                  height: 1.45,
                                ),
                              ),
                            ],
                          ),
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

  Widget _buildAnnouncementCard(Map<String, dynamic> announcement) {
    final category = announcement['category']?.toString().trim() ?? 'general';
    final courseCode = announcement['courseCode']?.toString().trim() ?? '';
    final lecturerName = announcement['lecturerName']?.toString().trim() ?? '';
    final sendEmail = announcement['sendEmail'] == true;
    final sessionVenue = announcement['sessionVenue']?.toString().trim() ?? '';
    final sessionTime =
        _formatSessionTime(announcement['sessionStartsAt']?.toString());
    final linkedClass = _findClassForAnnouncement(announcement);
    final isCancelled = category == 'cancelled';
    final isAttendanceOpen =
        category == 'attendance_open' || category == 'attendance_alert';
    final isSchedule = category == 'schedule_update';

    final Color accentColor = isCancelled
        ? const Color(0xFFDC2626)
        : isAttendanceOpen
            ? const Color(0xFF059669)
            : isSchedule
                ? const Color(0xFFD97706)
                : kAppRoyalBlue;
    final Color iconBg = isCancelled
        ? const Color(0xFFFEE2E2)
        : isAttendanceOpen
            ? const Color(0xFFECFDF5)
            : isSchedule
                ? const Color(0xFFFEF3C7)
                : const Color(0xFFEFF6FF);
    final String categoryLabel = isCancelled
        ? 'CANCELLED'
        : isAttendanceOpen
            ? 'ATTENDANCE'
            : isSchedule
                ? 'SCHEDULE'
                : courseCode.isNotEmpty
                    ? 'COURSE NOTICE'
                    : 'INSTITUTIONAL';
    final bool canCheckIn = linkedClass != null &&
        linkedClass.activeSession?.status == 'open' &&
        !isCancelled &&
        (announcement['sessionStatus']?.toString() == 'open' ||
            isAttendanceOpen);

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: kAppCardWhite,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: isCancelled
              ? const Color(0xFFFECACA)
              : const Color(0xFFE2E8F0),
        ),
        boxShadow: kCardShadow,
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: (widget.api != null && linkedClass != null)
              ? () => _openAnnouncementTarget(announcement)
              : null,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                    color: iconBg,
                    borderRadius: BorderRadius.circular(13),
                  ),
                  child: Icon(
                    isCancelled
                        ? Icons.event_busy_rounded
                        : isAttendanceOpen
                            ? Icons.qr_code_rounded
                            : isSchedule
                                ? Icons.calendar_month_rounded
                                : Icons.campaign_outlined,
                    color: accentColor,
                    size: 21,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          if (courseCode.isNotEmpty)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: iconBg,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                courseCode,
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                  color: accentColor,
                                ),
                              ),
                            ),
                          Text(
                            categoryLabel,
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: accentColor,
                            ),
                          ),
                          if (sendEmail)
                            const Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.mark_email_read_outlined,
                                  size: 12,
                                  color: kAppTextMuted,
                                ),
                                SizedBox(width: 3),
                                Text(
                                  'Emailed',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w600,
                                    color: kAppTextMuted,
                                  ),
                                ),
                              ],
                            ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              announcement['title']?.toString() ?? 'Announcement',
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: kAppDeepNavy,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            _formatRelative(
                              (announcement['sentAt'] ??
                                      announcement['createdAt'])
                                  ?.toString(),
                            ),
                            style: const TextStyle(
                              color: kAppTextMuted,
                              fontSize: 11,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 5),
                      Text(
                        announcement['message']?.toString() ?? '',
                        style: const TextStyle(
                          fontSize: 13,
                          color: kAppTextMuted,
                          height: 1.45,
                        ),
                      ),
                      if (lecturerName.isNotEmpty ||
                          sessionVenue.isNotEmpty ||
                          sessionTime.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 10,
                          runSpacing: 4,
                          children: [
                            if (lecturerName.isNotEmpty)
                              Text(
                                lecturerName,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: kAppDeepNavy,
                                ),
                              ),
                            if (sessionVenue.isNotEmpty ||
                                sessionTime.isNotEmpty)
                              Text(
                                [
                                  if (sessionVenue.isNotEmpty) sessionVenue,
                                  if (sessionTime.isNotEmpty) sessionTime,
                                ].join(' · '),
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w500,
                                  color: kAppTextMuted,
                                ),
                              ),
                          ],
                        ),
                      ],
                      if (widget.api != null && linkedClass != null) ...[
                        const SizedBox(height: 10),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              canCheckIn ? 'Open check-in' : 'Open course details',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: canCheckIn
                                    ? const Color(0xFF059669)
                                    : kAppRoyalBlue,
                              ),
                            ),
                            const SizedBox(width: 4),
                            Icon(
                              Icons.arrow_forward_rounded,
                              size: 14,
                              color: canCheckIn
                                  ? const Color(0xFF059669)
                                  : kAppRoyalBlue,
                            ),
                          ],
                        ),
                      ],
                    ],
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
