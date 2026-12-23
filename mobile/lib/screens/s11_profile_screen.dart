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

  void _requestRecapture() async {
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

  void _requestNewPhone() async {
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
          'Your face is processed by this self-hosted attendance service for matching and server-side analysis of a three-photo head-turn sequence. The registration image is discarded after an encrypted template is created. Flagged check-in photos are encrypted and deleted after 30 days. This analysis is not locally validated and does not prove liveness or approve attendance. You can withdraw consent later; biometric check-ins require lecturer review.',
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

  @override
  Widget build(BuildContext context) {
    final u = widget.user ?? widget.api.currentUser;
    final fullName = (u != null && u.fullName.trim().isNotEmpty)
        ? u.fullName
        : 'Student ${widget.studentIndex}';
    final email = u?.email ?? '${widget.studentIndex}@university.edu';
    final phone = u?.phone?.trim() ?? '';
    final department = u?.department ?? 'Not set';
    final faceEnrolled = _biometricConsentActive != false &&
        (_faceTemplateActive ?? u?.faceEnrolled == true);
    final parts =
        fullName.trim().split(' ').where((p) => p.isNotEmpty).toList();
    final initials = parts.length >= 2
        ? '${parts[0][0]}${parts[1][0]}'.toUpperCase()
        : widget.studentIndex.length >= 2
            ? widget.studentIndex
                .substring(widget.studentIndex.length - 2)
                .toUpperCase()
            : 'ST';
    final termParts = [
      if (_currentSemester.trim().isNotEmpty) _currentSemester.trim(),
      if (_currentAcademicYear.trim().isNotEmpty) _currentAcademicYear.trim(),
    ];

    return Scaffold(
      backgroundColor: kAppBg,
      extendBody: true,
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          color: kAppRoyalBlue,
          onRefresh: _refreshAll,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 118),
            children: [
              // Top Bar
              Row(
                children: [
                  _ProfileCircleBtn(
                    icon: Icons.chevron_left_rounded,
                    iconSize: 26,
                    onTap: () => widget.onTabChanged(0),
                  ),
                  const Expanded(
                    child: Text(
                      'Profile',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 18,
                        color: kAppDeepNavy,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  _ProfileCircleBtn(
                    icon: Icons.refresh_rounded,
                    iconSize: 20,
                    onTap: _refreshAll,
                  ),
                ],
              ),

              const SizedBox(height: 18),

              // Branded Deep Navy Student Identity Hero Card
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
                child: Stack(
                  children: [
                    Positioned(
                      top: -36,
                      right: -28,
                      child: Container(
                        width: 132,
                        height: 132,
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
                              if (termParts.isNotEmpty)
                                Flexible(
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 10,
                                      vertical: 5,
                                    ),
                                    decoration: BoxDecoration(
                                      color: kAppRollcallOrange
                                          .withValues(alpha: 0.18),
                                      borderRadius: BorderRadius.circular(16),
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
                                          size: 11,
                                          color: kAppRollcallOrange,
                                        ),
                                        const SizedBox(width: 6),
                                        Flexible(
                                          child: Text(
                                            termParts.join(' · '),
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
                                  color: faceEnrolled
                                      ? const Color(0xFF10B981)
                                          .withValues(alpha: 0.22)
                                      : Colors.white.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(16),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      faceEnrolled
                                          ? Icons.verified_rounded
                                          : Icons.shield_outlined,
                                      size: 12,
                                      color: faceEnrolled
                                          ? const Color(0xFF34D399)
                                          : Colors.white70,
                                    ),
                                    const SizedBox(width: 5),
                                    Text(
                                      faceEnrolled ? 'Verified ID' : 'Unverified',
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                        color: faceEnrolled
                                            ? const Color(0xFF34D399)
                                            : Colors.white70,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 18),
                          Row(
                            children: [
                              Stack(
                                alignment: Alignment.bottomRight,
                                children: [
                                  Container(
                                    width: 68,
                                    height: 68,
                                    decoration: BoxDecoration(
                                      shape: BoxShape.circle,
                                      gradient: const LinearGradient(
                                        begin: Alignment.topLeft,
                                        end: Alignment.bottomRight,
                                        colors: [
                                          kAppRoyalBlue,
                                          Color(0xFF1D4ED8),
                                        ],
                                      ),
                                      border: Border.all(
                                        color:
                                            Colors.white.withValues(alpha: 0.3),
                                        width: 2,
                                      ),
                                    ),
                                    alignment: Alignment.center,
                                    child: Text(
                                      initials,
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontWeight: FontWeight.w800,
                                        fontSize: 22,
                                      ),
                                    ),
                                  ),
                                  Container(
                                    width: 22,
                                    height: 22,
                                    decoration: BoxDecoration(
                                      color: faceEnrolled
                                          ? const Color(0xFF10B981)
                                          : kAppRollcallOrange,
                                      shape: BoxShape.circle,
                                      border: Border.all(
                                        color: kAppDeepNavy,
                                        width: 2,
                                      ),
                                    ),
                                    child: Icon(
                                      faceEnrolled
                                          ? Icons.check_rounded
                                          : Icons.priority_high_rounded,
                                      color: Colors.white,
                                      size: 12,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(width: 15),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      fullName,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 20,
                                        fontWeight: FontWeight.w800,
                                        letterSpacing: -0.4,
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      'Index ${widget.studentIndex} · $department',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        color:
                                            Colors.white.withValues(alpha: 0.8),
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      phone.isNotEmpty
                                          ? '$email · $phone'
                                          : email,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        color: Colors.white
                                            .withValues(alpha: 0.65),
                                        fontSize: 11.5,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 18),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 11,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.10),
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(
                                color: Colors.white.withValues(alpha: 0.14),
                              ),
                            ),
                            child: Row(
                              children: [
                                _HeroStatCol(
                                  label: 'Courses',
                                  value: _isLoadingStats
                                      ? '..'
                                      : '${_classCount ?? '--'}',
                                  onTap: () => widget.onTabChanged(1),
                                ),
                                _HeroStatDivider(),
                                _HeroStatCol(
                                  label: 'Standing',
                                  value: _isLoadingStats
                                      ? '..'
                                      : _attendanceRate == null
                                          ? '--'
                                          : '$_attendanceRate%',
                                  onTap: () => widget.onTabChanged(3),
                                ),
                                _HeroStatDivider(),
                                _HeroStatCol(
                                  label: 'Portrait',
                                  value: faceEnrolled ? 'Encrypted' : 'Not set',
                                  accent: faceEnrolled
                                      ? const Color(0xFF34D399)
                                      : kAppRollcallOrange,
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

              const SizedBox(height: 22),

              // Security & Biometric Identity Section
              const Text(
                'Biometrics & Bound Device',
                style: TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                  color: kAppDeepNavy,
                ),
              ),
              const SizedBox(height: 10),
              _ProfileActionCard(
                icon: Icons.face_retouching_natural,
                iconBg: const Color(0xFFEFF6FF),
                iconColor: kAppRoyalBlue,
                title: 'Registration Portrait',
                subtitle: _recapturePending
                    ? 'Re-capture request submitted for administrator review.'
                    : faceEnrolled
                        ? 'Encrypted face template and portrait are active.'
                        : 'No registration portrait submitted yet.',
                statusLabel: _recapturePending
                    ? 'Pending'
                    : faceEnrolled
                        ? 'Encrypted'
                        : 'Missing',
                statusBg: _recapturePending || !faceEnrolled
                    ? const Color(0xFFFEF3C7)
                    : const Color(0xFFECFDF5),
                statusFg: _recapturePending || !faceEnrolled
                    ? const Color(0xFFB45309)
                    : const Color(0xFF047857),
                actionLabel: 'Re-capture photo',
                onAction: _requestRecapture,
              ),
              const SizedBox(height: 10),
              _ProfileActionCard(
                icon: Icons.phonelink_lock_rounded,
                iconBg: const Color(0xFFFEF3C7),
                iconColor: kAppRollcallOrange,
                title: 'Registered Device',
                subtitle: _deviceRebindPending
                    ? 'New-phone re-bind request submitted for admin review.'
                    : u?.boundDeviceId != null
                        ? 'Your account is locked to your primary student phone.'
                        : 'No device link is currently recorded.',
                statusLabel: _deviceRebindPending
                    ? 'Submitted'
                    : u?.boundDeviceId != null
                        ? 'Linked'
                        : 'Unlinked',
                statusBg: _deviceRebindPending || u?.boundDeviceId == null
                    ? const Color(0xFFFEF3C7)
                    : const Color(0xFFECFDF5),
                statusFg: _deviceRebindPending || u?.boundDeviceId == null
                    ? const Color(0xFFB45309)
                    : const Color(0xFF047857),
                actionLabel: 'Request new phone re-bind',
                onAction: _requestNewPhone,
              ),
              const SizedBox(height: 10),
              _ProfileActionCard(
                icon: Icons.verified_user_outlined,
                iconBg: const Color(0xFFECFDF5),
                iconColor: const Color(0xFF059669),
                title: 'Privacy & Biometric Consent',
                subtitle: _biometricConsentActive == null
                    ? 'Loading your current biometric consent status...'
                    : _biometricConsentActive == true
                        ? 'Encrypted template active; flagged check-in photos expire after 30 days.'
                        : 'Consent withdrawn; stored face data has been deleted.',
                statusLabel: _revokingBiometricConsent
                    ? 'Working'
                    : _biometricConsentActive == null
                        ? 'Loading'
                        : _biometricConsentActive == true
                            ? 'Active'
                            : 'Revoked',
                statusBg: _biometricConsentActive == true
                    ? const Color(0xFFECFDF5)
                    : const Color(0xFFFEE2E2),
                statusFg: _biometricConsentActive == true
                    ? const Color(0xFF047857)
                    : const Color(0xFFB91C1C),
                actionLabel: _revokingBiometricConsent
                    ? 'Processing...'
                    : _biometricConsentActive == null
                        ? 'Refresh status'
                        : _biometricConsentActive == true
                            ? 'Withdraw consent and delete data'
                            : 'Restore consent & re-enroll',
                onAction: _biometricConsentActive == null
                    ? _loadBiometricStatus
                    : _biometricConsentActive == true
                        ? _revokeBiometricConsent
                        : _restoreBiometricConsent,
              ),

              const SizedBox(height: 22),

              // Preferences & Support Group
              const Text(
                'Preferences & Support',
                style: TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                  color: kAppDeepNavy,
                ),
              ),
              const SizedBox(height: 10),
              Container(
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(
                  color: kAppCardWhite,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                  boxShadow: kCardShadow,
                ),
                child: Column(
                  children: [
                    _SupportNavRow(
                      icon: Icons.tune_rounded,
                      iconBg: const Color(0xFFEFF6FF),
                      iconColor: kAppRoyalBlue,
                      title: 'Settings & accessibility',
                      subtitle: 'Text scaling and notification preferences',
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => const SettingsScreen(),
                        ),
                      ),
                    ),
                    const Divider(
                      height: 1,
                      indent: 68,
                      color: Color(0xFFF1F5F9),
                    ),
                    _SupportNavRow(
                      icon: Icons.gpp_maybe_outlined,
                      iconBg: const Color(0xFFFEF3C7),
                      iconColor: kAppRollcallOrange,
                      title: 'Report an index number issue',
                      subtitle:
                          'Dispute if your index is linked to another profile',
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
              ),

              const SizedBox(height: 22),

              // Log Out Button
              SizedBox(
                width: double.infinity,
                height: 54,
                child: OutlinedButton.icon(
                  onPressed: _logout,
                  icon: const Icon(
                    Icons.logout_rounded,
                    color: Color(0xFFDC2626),
                    size: 19,
                  ),
                  label: const Text(
                    'Log out',
                    style: TextStyle(
                      color: Color(0xFFDC2626),
                      fontWeight: FontWeight.w700,
                      fontSize: 15,
                    ),
                  ),
                  style: OutlinedButton.styleFrom(
                    backgroundColor: const Color(0xFFFEF2F2),
                    side: const BorderSide(color: Color(0xFFFECACA)),
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(27),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      bottomNavigationBar: FloatingPillNav(
        currentIndex: 4,
        onTap: widget.onTabChanged,
      ),
    );
  }
}

class _ProfileCircleBtn extends StatelessWidget {
  final IconData icon;
  final double iconSize;
  final VoidCallback onTap;

  const _ProfileCircleBtn({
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

class _HeroStatCol extends StatelessWidget {
  final String label;
  final String value;
  final Color? accent;
  final VoidCallback? onTap;

  const _HeroStatCol({
    required this.label,
    required this.value,
    this.accent,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final content = Column(
      children: [
        Text(
          value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            color: accent ?? Colors.white,
            fontSize: 16,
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
    );

    if (onTap == null) return Expanded(child: content);
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        behavior: HitTestBehavior.opaque,
        child: content,
      ),
    );
  }
}

class _HeroStatDivider extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      width: 1,
      height: 26,
      color: Colors.white.withValues(alpha: 0.16),
    );
  }
}

class _ProfileActionCard extends StatelessWidget {
  final IconData icon;
  final Color iconBg;
  final Color iconColor;
  final String title;
  final String subtitle;
  final String statusLabel;
  final Color statusBg;
  final Color statusFg;
  final String actionLabel;
  final VoidCallback onAction;

  const _ProfileActionCard({
    required this.icon,
    required this.iconBg,
    required this.iconColor,
    required this.title,
    required this.subtitle,
    required this.statusLabel,
    required this.statusBg,
    required this.statusFg,
    required this.actionLabel,
    required this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: kAppCardWhite,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: kCardShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: iconBg,
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, color: iconColor, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 14.5,
                    color: kAppDeepNavy,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: statusBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  statusLabel,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: statusFg,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            subtitle,
            style: const TextStyle(
              fontSize: 12.5,
              color: kAppTextMuted,
              height: 1.4,
            ),
          ),
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerLeft,
            child: Material(
              color: const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(14),
              child: InkWell(
                onTap: onAction,
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        actionLabel,
                        style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w700,
                          color: kAppRoyalBlue,
                        ),
                      ),
                      const SizedBox(width: 4),
                      const Icon(
                        Icons.arrow_forward_rounded,
                        size: 14,
                        color: kAppRoyalBlue,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SupportNavRow extends StatelessWidget {
  final IconData icon;
  final Color iconBg;
  final Color iconColor;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  const _SupportNavRow({
    required this.icon,
    required this.iconBg,
    required this.iconColor,
    required this.title,
    required this.subtitle,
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
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, color: iconColor, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                        color: kAppDeepNavy,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: const TextStyle(
                        fontSize: 12,
                        color: kAppTextMuted,
                      ),
                    ),
                  ],
                ),
              ),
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
