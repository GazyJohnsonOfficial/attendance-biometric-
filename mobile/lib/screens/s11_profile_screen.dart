import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import '../widgets/floating_pill_nav.dart';
import 's1_login_screen.dart';
import 's3_face_capture_screen.dart';
import 's12_dispute_claim_screen.dart';
import 'settings_screen.dart';

class S11ProfileScreen extends StatefulWidget {
  final ApiService api;
  final String studentIndex;
  final StudentUser? user;
  final Function(int) onTabChanged;

  const S11ProfileScreen({
    super.key,
    required this.api,
    required this.studentIndex,
    this.user,
    required this.onTabChanged,
  });

  @override
  State<S11ProfileScreen> createState() => _S11ProfileScreenState();
}

class _S11ProfileScreenState extends State<S11ProfileScreen> {
  bool _recapturePending = false;
  bool _deviceRebindPending = false;
  bool? _biometricConsentActive;
  bool? _faceTemplateActive;
  bool _revokingBiometricConsent = false;
  int? _classCount;
  int? _attendanceRate;
  String _currentSemester = '';
  String _currentAcademicYear = '';
  bool _isLoadingStats = true;

  @override
  void initState() {
    super.initState();
    _loadStats();
    _loadBiometricStatus();
  }

  Future<void> _refreshAll() async {
    await Future.wait([
      _loadStats(),
      _loadBiometricStatus(),
    ]);
  }

  Future<void> _loadBiometricStatus() async {
    try {
      final status = await widget.api.getBiometricStatus();
      if (!mounted) return;
      setState(() {
        _biometricConsentActive = status['consentActive'] == true;
        _faceTemplateActive = status['faceEnrolled'] == true;
      });
    } catch (e) {
      if (!mounted) return;
      showAppErrorDialog(
        context,
        title: 'Biometric status could not load',
        message: e.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _loadBiometricStatus,
      );
    }
  }

  Future<void> _loadStats() async {
    try {
      final summary = await widget.api.getMyClassesSummary();
      final history = await widget.api.getAttendanceHistory();
      final rawList = summary['classes'] as List? ?? [];
      final pct = (history['percentage'] ?? 0) as int;

      if (!mounted) return;
      setState(() {
        _classCount = rawList.length;
        _attendanceRate = pct;
        _currentSemester = (summary['currentSemester'] ?? '') as String;
        _currentAcademicYear =
            (summary['currentAcademicYear'] ?? '') as String;
        _isLoadingStats = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _isLoadingStats = false);
      showAppErrorDialog(
        context,
        title: 'Profile details could not load',
        message: e.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _loadStats,
      );
    }
  }

  Future<void> _requestRecapture() async {
    setState(() => _recapturePending = true);
    try {
      final response = await widget.api.requestPhotoRecapture();
      if (!mounted) return;
      final message = response['message'];
      showAppToast(
        context,
        type: AppPopupType.success,
        title: 'Re-Capture Requested',
        message: message is String && message.isNotEmpty
            ? message
            : 'Photo re-capture request submitted for review.',
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _recapturePending = false);
      showAppErrorDialog(
        context,
        title: 'Photo request was not sent',
        message: e.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _requestRecapture,
      );
    }
  }

  Future<void> _requestNewPhone() async {
    setState(() => _deviceRebindPending = true);
    try {
      final response = await widget.api.requestDeviceRebind();
      if (!mounted) return;
      final message = response['message'];
      showAppToast(
        context,
        type: AppPopupType.info,
        title: 'Device Change Requested',
        message: message is String && message.isNotEmpty
            ? message
            : 'Device re-bind request submitted for campus admin review.',
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _deviceRebindPending = false);
      showAppErrorDialog(
        context,
        title: 'Phone change request was not sent',
        message: e.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _requestNewPhone,
      );
    }
  }

  void _openPortraitSheet(bool faceEnrolled) {
    _showDetailSheet(
      icon: Icons.face_retouching_natural,
      iconBg: const Color(0xFFEEF2FF),
      iconColor: kAppRoyalBlue,
      title: 'Registration Portrait',
      badgeText: _recapturePending
          ? 'Pending review'
          : faceEnrolled
              ? 'Encrypted & Active'
              : 'Not set',
      badgeBg: _recapturePending || !faceEnrolled
          ? const Color(0xFFFEF3C7)
          : const Color(0xFFECFDF5),
      badgeFg: _recapturePending || !faceEnrolled
          ? const Color(0xFFB45309)
          : const Color(0xFF047857),
      description: _recapturePending
          ? 'Your photo re-capture request has been sent. Your current registration portrait stays active until a lecturer or administrator approves the update.'
          : faceEnrolled
              ? 'Your encrypted facial template and portrait are linked to your student account. Request a re-capture if your appearance has changed significantly.'
              : 'Complete face enrollment so your courses can verify attendance check-ins automatically.',
      actionLabel: _recapturePending
          ? 'Request already submitted'
          : 'Request photo re-capture',
      actionEnabled: !_recapturePending,
      onAction: () {
        Navigator.pop(context);
        _requestRecapture();
      },
    );
  }

  void _openDeviceSheet(StudentUser? user) {
    final isLinked = user?.boundDeviceId != null;
    _showDetailSheet(
      icon: Icons.phonelink_lock_rounded,
      iconBg: const Color(0xFFFEF3C7),
      iconColor: const Color(0xFFD97706),
      title: 'Registered Device',
      badgeText: _deviceRebindPending
          ? 'Request submitted'
          : isLinked
              ? 'Bound to this phone'
              : 'Unlinked',
      badgeBg: _deviceRebindPending || !isLinked
          ? const Color(0xFFFEF3C7)
          : const Color(0xFFECFDF5),
      badgeFg: _deviceRebindPending || !isLinked
          ? const Color(0xFFB45309)
          : const Color(0xFF047857),
      description: _deviceRebindPending
          ? 'Your request to bind a new phone has been logged. An administrator will verify your email and approve the transfer.'
          : isLinked
              ? 'Your account is protected by hardware-bound device keys on this phone so nobody else can mark attendance using your index number.'
              : 'No primary phone key is linked yet. If you switched devices, request a new-phone approval.',
      actionLabel: _deviceRebindPending
          ? 'Transfer request pending'
          : 'Request new phone re-bind',
      actionEnabled: !_deviceRebindPending,
      onAction: () {
        Navigator.pop(context);
        _requestNewPhone();
      },
    );
  }

  void _showDetailSheet({
    required IconData icon,
    required Color iconBg,
    required Color iconColor,
    required String title,
    required String badgeText,
    required Color badgeBg,
    required Color badgeFg,
    required String description,
    required String actionLabel,
    required bool actionEnabled,
    required VoidCallback onAction,
  }) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 14, 24, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 38,
                  height: 4,
                  decoration: BoxDecoration(
                    color: const Color(0xFFE2E8F0),
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: iconBg,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Icon(icon, color: iconColor, size: 22),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: kAppDeepNavy,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 9,
                            vertical: 3,
                          ),
                          decoration: BoxDecoration(
                            color: badgeBg,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            badgeText,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: badgeFg,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Text(
                description,
                style: const TextStyle(
                  fontSize: 13.5,
                  color: kAppTextMuted,
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 22),
              SizedBox(
                width: double.infinity,
                height: 50,
                child: ElevatedButton(
                  onPressed: actionEnabled ? onAction : null,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: kAppDeepNavy,
                    foregroundColor: Colors.white,
                    disabledBackgroundColor: const Color(0xFFE2E8F0),
                    disabledForegroundColor: kAppTextMuted,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                  child: Text(
                    actionLabel,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _revokeBiometricConsent() async {
    if (_revokingBiometricConsent || _biometricConsentActive != true) return;
    final confirmed = await showAppConfirmPopup(
      context,
      type: AppPopupType.warning,
      title: 'Withdraw biometric consent?',
      message:
          'This deletes your encrypted face template, registration portrait, and retained check-in images. Future biometric check-ins will require consent and a new face enrollment.',
      confirmLabel: 'Withdraw and delete',
      cancelLabel: 'Keep consent',
    );
    if (confirmed != true) return;

    setState(() => _revokingBiometricConsent = true);
    try {
      final response = await widget.api.revokeBiometricConsent();
      if (!mounted) return;
      setState(() {
        _revokingBiometricConsent = false;
        _biometricConsentActive = false;
        _faceTemplateActive = false;
      });
      final currentUser = widget.api.currentUser;
      if (currentUser != null) {
        widget.api.currentUser = StudentUser(
          id: currentUser.id,
          indexNumber: currentUser.indexNumber,
          fullName: currentUser.fullName,
          email: currentUser.email,
          department: currentUser.department,
          departmentActive: currentUser.departmentActive,
          phone: currentUser.phone,
          faceEnrolled: false,
          biometricConsentActive: false,
          boundDeviceId: currentUser.boundDeviceId,
        );
      }
      final message = response['message'];
      showAppToast(
        context,
        type: AppPopupType.info,
        title: 'Consent Withdrawn',
        message: message is String
            ? message
            : 'Biometric consent withdrawn and stored data deleted.',
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _revokingBiometricConsent = false);
      showAppErrorDialog(
        context,
        title: 'Consent could not be withdrawn',
        message: e.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _revokeBiometricConsent,
      );
    }
  }

  void _restoreBiometricConsent() async {
    if (_revokingBiometricConsent || _biometricConsentActive == true) return;
    final user = widget.user ?? widget.api.currentUser;
    if (user == null) {
      showAppErrorDialog(
        context,
        title: 'Face enrollment unavailable',
        message: 'Sign in again before restoring biometric consent.',
        actionLabel: 'Log in',
        onAction: _logout,
      );
      return;
    }
    final confirmed = await showAppConfirmPopup(
      context,
      type: AppPopupType.info,
      title: 'Restore biometric consent?',
      message:
          'Your face is processed by this self-hosted attendance service for matching and server-side analysis of a three-photo head-turn sequence. The registration image is discarded after an encrypted template is created. Flagged check-in photos are encrypted and deleted after 30 days. You can withdraw consent later; biometric check-ins require lecturer review.',
      confirmLabel: 'Agree and continue',
      cancelLabel: 'Cancel',
    );
    if (confirmed != true) return;

    setState(() => _revokingBiometricConsent = true);
    try {
      await widget.api.grantBiometricConsent();
      if (!mounted) return;
      final enrollmentUser = StudentUser(
        id: user.id,
        indexNumber: user.indexNumber,
        fullName: user.fullName,
        email: user.email,
        department: user.department,
        departmentActive: user.departmentActive,
        phone: user.phone,
        faceEnrolled: false,
        biometricConsentActive: true,
        boundDeviceId: user.boundDeviceId,
      );
      widget.api.currentUser = enrollmentUser;
      setState(() {
        _revokingBiometricConsent = false;
        _biometricConsentActive = true;
        _faceTemplateActive = false;
      });
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(
          builder: (_) => S3FaceCaptureScreen(
            api: widget.api,
            user: enrollmentUser,
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _revokingBiometricConsent = false);
      showAppErrorDialog(
        context,
        title: 'Consent could not be restored',
        message: e.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _restoreBiometricConsent,
      );
    }
  }

  Future<void> _logout() async {
    final confirmed = await showAppConfirmPopup(
      context,
      type: AppPopupType.error,
      title: 'Log out',
      message: 'Are you sure you want to log out of your student account?',
      confirmLabel: 'Log out',
      cancelLabel: 'Cancel',
    );
    if (!confirmed) return;
    String? logoutError;
    try {
      await widget.api.logout();
    } on Exception catch (error) {
      logoutError = error.toString().replaceAll('Exception: ', '');
    }
    if (!mounted) return;
    if (logoutError != null) {
      await showAppErrorDialog(
        context,
        title: 'Server sign-out could not complete',
        message:
            'You are signed out on this device, but the server session could not be revoked: $logoutError',
      );
      if (!mounted) return;
    }
    Navigator.pushAndRemoveUntil(
      context,
      MaterialPageRoute(builder: (_) => S1LoginScreen(api: widget.api)),
      (route) => false,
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

  @override
  Widget build(BuildContext context) {
    final u = widget.user ?? widget.api.currentUser;
    final fullName = (u != null && u.fullName.trim().isNotEmpty)
        ? u.fullName.trim()
        : 'Student ${widget.studentIndex}';
    final email = (u?.email.trim().isNotEmpty ?? false)
        ? u!.email.trim()
        : '${widget.studentIndex}@university.edu';
    final phone = u?.phone?.trim() ?? '';
    final department = (u?.department?.trim().isNotEmpty ?? false)
        ? u!.department!.trim()
        : 'Not assigned';
    final faceEnrolled = _biometricConsentActive != false &&
        (_faceTemplateActive ?? u?.faceEnrolled == true);

    final parts = fullName.split(' ').where((p) => p.isNotEmpty).toList();
    final initials = parts.length >= 2
        ? '${parts[0][0]}${parts[1][0]}'.toUpperCase()
        : widget.studentIndex.length >= 2
            ? widget.studentIndex
                .substring(widget.studentIndex.length - 2)
                .toUpperCase()
            : 'ST';

    final semFormatted = _formatSemesterTitle(_currentSemester);
    final termParts = [
      if (semFormatted.isNotEmpty) semFormatted,
      if (_currentAcademicYear.trim().isNotEmpty) _currentAcademicYear.trim(),
    ];
    final termLabel =
        termParts.isNotEmpty ? termParts.join(' · ') : 'Current Term';

    return Scaffold(
      backgroundColor: const Color(0xFFF4F6FB),
      extendBody: true,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            // Pinned Clean App Bar
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 10),
              child: Row(
                children: [
                  _CircleNavBtn(
                    icon: Icons.chevron_left_rounded,
                    iconSize: 24,
                    onTap: () => widget.onTabChanged(0),
                  ),
                  const Expanded(
                    child: Text(
                      'Profile',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 17.5,
                        color: kAppDeepNavy,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  _CircleNavBtn(
                    icon: Icons.refresh_rounded,
                    iconSize: 20,
                    onTap: _refreshAll,
                  ),
                ],
              ),
            ),

            Expanded(
              child: RefreshIndicator(
                color: kAppRoyalBlue,
                onRefresh: _refreshAll,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 120),
                  children: [
                    // Native Clean Centered Student Profile Header Card
                    Container(
                      padding: const EdgeInsets.fromLTRB(20, 24, 20, 20),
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
                        children: [
                          // Centered Monogram Avatar + Verification Tick
                          Stack(
                            alignment: Alignment.bottomRight,
                            children: [
                              Container(
                                width: 82,
                                height: 82,
                                decoration: const BoxDecoration(
                                  shape: BoxShape.circle,
                                  gradient: LinearGradient(
                                    begin: Alignment.topLeft,
                                    end: Alignment.bottomRight,
                                    colors: [kAppRoyalBlue, kAppDeepNavy],
                                  ),
                                ),
                                alignment: Alignment.center,
                                child: Text(
                                  initials,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 27,
                                    fontWeight: FontWeight.w800,
                                    letterSpacing: 0.5,
                                  ),
                                ),
                              ),
                              Container(
                                width: 26,
                                height: 26,
                                decoration: BoxDecoration(
                                  color: faceEnrolled
                                      ? const Color(0xFF10B981)
                                      : kAppRollcallOrange,
                                  shape: BoxShape.circle,
                                  boxShadow: const [
                                    BoxShadow(
                                      color: Colors.white,
                                      spreadRadius: 2.5,
                                    ),
                                  ],
                                ),
                                child: Icon(
                                  faceEnrolled
                                      ? Icons.check_rounded
                                      : Icons.priority_high_rounded,
                                  color: Colors.white,
                                  size: 15,
                                ),
                              ),
                            ],
                          ),

                          const SizedBox(height: 14),

                          Text(
                            fullName,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.w800,
                              color: kAppDeepNavy,
                              letterSpacing: -0.4,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${widget.studentIndex} · $department',
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w600,
                              color: kAppTextMuted,
                            ),
                          ),

                          const SizedBox(height: 12),

                          Wrap(
                            alignment: WrapAlignment.center,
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
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: Text(
                                  termLabel,
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w700,
                                    color: kAppRoyalBlue,
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 11,
                                  vertical: 5,
                                ),
                                decoration: BoxDecoration(
                                  color: faceEnrolled
                                      ? const Color(0xFFECFDF5)
                                      : const Color(0xFFFEF3C7),
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      faceEnrolled
                                          ? Icons.verified_rounded
                                          : Icons.shield_outlined,
                                      size: 12.5,
                                      color: faceEnrolled
                                          ? const Color(0xFF047857)
                                          : const Color(0xFFB45309),
                                    ),
                                    const SizedBox(width: 4),
                                    Text(
                                      faceEnrolled
                                          ? 'Verified ID'
                                          : 'Unverified',
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w700,
                                        color: faceEnrolled
                                            ? const Color(0xFF047857)
                                            : const Color(0xFFB45309),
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

                    const SizedBox(height: 14),

                    // Clean 2-Up Metric Summary Row
                    Row(
                      children: [
                        Expanded(
                          child: _QuickStatCard(
                            icon: Icons.menu_book_rounded,
                            iconBg: const Color(0xFFEEF2FF),
                            iconColor: kAppRoyalBlue,
                            value: _isLoadingStats
                                ? '..'
                                : '${_classCount ?? 0}',
                            label: 'Enrolled Courses',
                            onTap: () => widget.onTabChanged(1),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: _QuickStatCard(
                            icon: Icons.insights_rounded,
                            iconBg: const Color(0xFFFFF7ED),
                            iconColor: const Color(0xFFEA580C),
                            value: _isLoadingStats
                                ? '..'
                                : '${_attendanceRate ?? 0}%',
                            label: 'Attendance Rate',
                            onTap: () => widget.onTabChanged(3),
                          ),
                        ),
                      ],
                    ),

                    const SizedBox(height: 22),

                    // Section 1: Personal Information (Native Grouped Container)
                    const _SectionLabel('STUDENT DETAILS'),
                    const SizedBox(height: 8),
                    _GroupedSurface(
                      children: [
                        _DetailTile(
                          icon: Icons.badge_outlined,
                          iconBg: const Color(0xFFEEF2FF),
                          iconColor: kAppRoyalBlue,
                          label: 'Index Number',
                          value: widget.studentIndex,
                        ),
                        const _RowDivider(),
                        _DetailTile(
                          icon: Icons.email_outlined,
                          iconBg: const Color(0xFFF0F9FF),
                          iconColor: const Color(0xFF0284C7),
                          label: 'University Email',
                          value: email,
                        ),
                        if (phone.isNotEmpty) ...[
                          const _RowDivider(),
                          _DetailTile(
                            icon: Icons.phone_outlined,
                            iconBg: const Color(0xFFECFDF5),
                            iconColor: const Color(0xFF059669),
                            label: 'Phone Number',
                            value: phone,
                          ),
                        ],
                      ],
                    ),

                    const SizedBox(height: 22),

                    // Section 2: Biometric & Bound Device (Clean Tappable List Rows)
                    const _SectionLabel('SECURITY & BIOMETRICS'),
                    const SizedBox(height: 8),
                    _GroupedSurface(
                      children: [
                        _ActionListRow(
                          icon: Icons.face_retouching_natural,
                          iconBg: const Color(0xFFEEF2FF),
                          iconColor: kAppRoyalBlue,
                          title: 'Registration Portrait',
                          subtitle: _recapturePending
                              ? 'Re-capture request pending'
                              : faceEnrolled
                                  ? 'Encrypted face template active'
                                  : 'Capture needed for verification',
                          badgeLabel: _recapturePending
                              ? 'Pending'
                              : faceEnrolled
                                  ? 'Encrypted'
                                  : 'Missing',
                          badgeBg: _recapturePending || !faceEnrolled
                              ? const Color(0xFFFEF3C7)
                              : const Color(0xFFECFDF5),
                          badgeFg: _recapturePending || !faceEnrolled
                              ? const Color(0xFFB45309)
                              : const Color(0xFF047857),
                          onTap: () => _openPortraitSheet(faceEnrolled),
                        ),
                        const _RowDivider(),
                        _ActionListRow(
                          icon: Icons.phonelink_lock_rounded,
                          iconBg: const Color(0xFFFFF7ED),
                          iconColor: const Color(0xFFEA580C),
                          title: 'Registered Device',
                          subtitle: _deviceRebindPending
                              ? 'Device transfer request submitted'
                              : u?.boundDeviceId != null
                                  ? 'Hardware key bound to this phone'
                                  : 'No active phone key recorded',
                          badgeLabel: _deviceRebindPending
                              ? 'Pending'
                              : u?.boundDeviceId != null
                                  ? 'Linked'
                                  : 'Unlinked',
                          badgeBg:
                              _deviceRebindPending || u?.boundDeviceId == null
                                  ? const Color(0xFFFEF3C7)
                                  : const Color(0xFFECFDF5),
                          badgeFg:
                              _deviceRebindPending || u?.boundDeviceId == null
                                  ? const Color(0xFFB45309)
                                  : const Color(0xFF047857),
                          onTap: () => _openDeviceSheet(u),
                        ),
                        const _RowDivider(),
                        _ActionListRow(
                          icon: Icons.verified_user_outlined,
                          iconBg: const Color(0xFFECFDF5),
                          iconColor: const Color(0xFF059669),
                          title: 'Biometric Consent',
                          subtitle: _revokingBiometricConsent
                              ? 'Updating consent status...'
                              : _biometricConsentActive == null
                                  ? 'Checking consent status...'
                                  : _biometricConsentActive == true
                                      ? 'Tap to review or withdraw consent'
                                      : 'Tap to restore consent & re-enroll',
                          badgeLabel: _revokingBiometricConsent
                              ? 'Working'
                              : _biometricConsentActive == null
                                  ? 'Loading'
                                  : _biometricConsentActive == true
                                      ? 'Active'
                                      : 'Revoked',
                          badgeBg: _biometricConsentActive == true
                              ? const Color(0xFFECFDF5)
                              : const Color(0xFFFEE2E2),
                          badgeFg: _biometricConsentActive == true
                              ? const Color(0xFF047857)
                              : const Color(0xFFB91C1C),
                          onTap: _biometricConsentActive == null
                              ? _loadBiometricStatus
                              : _biometricConsentActive == true
                                  ? _revokeBiometricConsent
                                  : _restoreBiometricConsent,
                        ),
                      ],
                    ),

                    const SizedBox(height: 22),

                    // Section 3: Preferences & Support
                    const _SectionLabel('PREFERENCES & SUPPORT'),
                    const SizedBox(height: 8),
                    _GroupedSurface(
                      children: [
                        _ActionListRow(
                          icon: Icons.tune_rounded,
                          iconBg: const Color(0xFFEEF2FF),
                          iconColor: kAppRoyalBlue,
                          title: 'Settings & Accessibility',
                          subtitle: 'Text scaling and notification alerts',
                          onTap: () => Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => const SettingsScreen(),
                            ),
                          ),
                        ),
                        const _RowDivider(),
                        _ActionListRow(
                          icon: Icons.gpp_maybe_outlined,
                          iconBg: const Color(0xFFFEF3C7),
                          iconColor: const Color(0xFFD97706),
                          title: 'Report Index Issue',
                          subtitle:
                              'Open a dispute if someone claimed your index',
                          onTap: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => S12DisputeClaimScreen(
                                  api: widget.api,
                                  indexNumber: widget.studentIndex,
                                  email: email,
                                  fullName: fullName,
                                ),
                              ),
                            );
                          },
                        ),
                      ],
                    ),

                    const SizedBox(height: 22),

                    // Clean Soft Sign-Out Card Row
                    Material(
                      color: const Color(0xFFFFF1F2),
                      borderRadius: BorderRadius.circular(20),
                      child: InkWell(
                        onTap: _logout,
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          height: 54,
                          alignment: Alignment.center,
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.logout_rounded,
                                color: Color(0xFFDC2626),
                                size: 19,
                              ),
                              SizedBox(width: 8),
                              Text(
                                'Log out',
                                style: TextStyle(
                                  color: Color(0xFFDC2626),
                                  fontWeight: FontWeight.w700,
                                  fontSize: 15,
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
            ),
          ],
        ),
      ),
      bottomNavigationBar: FloatingPillNav(
        currentIndex: 4,
        onTap: widget.onTabChanged,
      ),
    );
  }
}

class _CircleNavBtn extends StatelessWidget {
  final IconData icon;
  final double iconSize;
  final VoidCallback onTap;

  const _CircleNavBtn({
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

class _QuickStatCard extends StatelessWidget {
  final IconData icon;
  final Color iconBg;
  final Color iconColor;
  final String value;
  final String label;
  final VoidCallback onTap;

  const _QuickStatCard({
    required this.icon,
    required this.iconBg,
    required this.iconColor,
    required this.value,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(22),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(22),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(22),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0B0F172A),
                blurRadius: 18,
                offset: Offset(0, 6),
              ),
            ],
          ),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(13),
                ),
                child: Icon(icon, color: iconColor, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      value,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.w800,
                        color: kAppDeepNavy,
                      ),
                    ),
                    Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: kAppTextMuted,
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

class _SectionLabel extends StatelessWidget {
  final String text;

  const _SectionLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 4),
      child: Text(
        text,
        style: const TextStyle(
          fontSize: 11.5,
          fontWeight: FontWeight.w800,
          letterSpacing: 0.7,
          color: kAppTextMuted,
        ),
      ),
    );
  }
}

class _GroupedSurface extends StatelessWidget {
  final List<Widget> children;

  const _GroupedSurface({required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0B0F172A),
            blurRadius: 20,
            offset: Offset(0, 6),
          ),
        ],
      ),
      child: Column(children: children),
    );
  }
}

class _RowDivider extends StatelessWidget {
  const _RowDivider();

  @override
  Widget build(BuildContext context) {
    return const Divider(
      height: 1,
      indent: 68,
      endIndent: 16,
      color: Color(0xFFF1F5F9),
    );
  }
}

class _DetailTile extends StatelessWidget {
  final IconData icon;
  final Color iconBg;
  final Color iconColor;
  final String label;
  final String value;

  const _DetailTile({
    required this.icon,
    required this.iconBg,
    required this.iconColor,
    required this.label,
    required this.value,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: iconBg,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: iconColor, size: 19),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: const TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w600,
                    color: kAppTextMuted,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  value,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: kAppDeepNavy,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ActionListRow extends StatelessWidget {
  final IconData icon;
  final Color iconBg;
  final Color iconColor;
  final String title;
  final String subtitle;
  final String? badgeLabel;
  final Color? badgeBg;
  final Color? badgeFg;
  final VoidCallback onTap;

  const _ActionListRow({
    required this.icon,
    required this.iconBg,
    required this.iconColor,
    required this.title,
    required this.subtitle,
    this.badgeLabel,
    this.badgeBg,
    this.badgeFg,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: iconColor, size: 19),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w700,
                        color: kAppDeepNavy,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        color: kAppTextMuted,
                      ),
                    ),
                  ],
                ),
              ),
              if (badgeLabel != null) ...[
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 9,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: badgeBg ?? const Color(0xFFEEF2FF),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    badgeLabel!,
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      color: badgeFg ?? kAppRoyalBlue,
                    ),
                  ),
                ),
              ],
              const SizedBox(width: 4),
              const Icon(
                Icons.chevron_right_rounded,
                size: 20,
                color: kAppTextMuted,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
