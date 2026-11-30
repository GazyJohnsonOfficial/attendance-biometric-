import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import '../widgets/floating_pill_nav.dart';
import 's1_login_screen.dart';
import 's12_dispute_claim_screen.dart';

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
  int? _classCount;
  int? _attendanceRate;
  bool _isLoadingStats = true;

  @override
  void initState() {
    super.initState();
    _loadStats();
  }

  void _loadStats() async {
    try {
      final summary = await widget.api.getMyClassesSummary(widget.studentIndex);
      final history =
          await widget.api.getAttendanceHistory(widget.studentIndex);
      final rawList = summary['classes'] as List? ?? [];
      final pct = (history['percentage'] ?? 0) as int;

      if (!mounted) return;
      setState(() {
        _classCount = rawList.length;
        _attendanceRate = pct;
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
      final response =
          await widget.api.requestPhotoRecapture(widget.studentIndex);
      if (!mounted) return;
      final message = response['message'];
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(message is String && message.isNotEmpty
              ? message
              : 'Photo re-capture request submitted for review.'),
        ),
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
      final response =
          await widget.api.requestDeviceRebind(widget.studentIndex);
      if (!mounted) return;
      final message = response['message'];
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(message is String && message.isNotEmpty
              ? message
              : 'Device re-bind request submitted for campus admin review.'),
        ),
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

  void _logout() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Text('Log out',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
        content: const Text(
            'Are you sure you want to log out of your student account?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel', style: TextStyle(color: kAppTextMuted)),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(ctx);
              widget.api.setToken(null);
              Navigator.pushAndRemoveUntil(
                context,
                MaterialPageRoute(
                    builder: (_) => S1LoginScreen(api: widget.api)),
                (route) => false,
              );
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFDC2626),
              elevation: 0,
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12)),
            ),
            child: const Text('Log out',
                style: TextStyle(
                    color: Colors.white, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final u = widget.user ?? widget.api.currentUser;
    final fullName = (u != null && u.fullName.trim().isNotEmpty)
        ? u.fullName
        : 'Student ${widget.studentIndex}';
    final email = u?.email ?? '${widget.studentIndex}@st.school.edu.gh';
    final parts =
        fullName.trim().split(' ').where((p) => p.isNotEmpty).toList();
    final initials = parts.length >= 2
        ? '${parts[0][0]}${parts[1][0]}'.toUpperCase()
        : widget.studentIndex.length >= 2
            ? widget.studentIndex
                .substring(widget.studentIndex.length - 2)
                .toUpperCase()
            : 'ST';

    return Scaffold(
      backgroundColor: kAppBg,
      extendBody: true,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 110),
          children: [
            // ── Top Bar ───────────────────────────────────────────────────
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
                    'Profile',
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
                  child: const Icon(Icons.shield_outlined,
                      size: 20, color: kAppTextDark),
                ),
              ],
            ),

            const SizedBox(height: 20),

            // ── Hero Profile Card ─────────────────────────────────────────
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                color: kAppCardWhite,
                borderRadius: BorderRadius.circular(24),
                boxShadow: kCardShadow,
              ),
              child: Column(
                children: [
                  Stack(
                    alignment: Alignment.bottomRight,
                    children: [
                      CircleAvatar(
                        radius: 40,
                        backgroundColor: kAppBlack,
                        child: Text(
                          initials,
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w800,
                            fontSize: 26,
                          ),
                        ),
                      ),
                      Container(
                        width: 26,
                        height: 26,
                        decoration: BoxDecoration(
                          color: const Color(0xFF10B981),
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 2),
                        ),
                        child: const Icon(Icons.check,
                            color: Colors.white, size: 14),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Text(
                    fullName,
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                      color: kAppTextDark,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    email,
                    style: const TextStyle(fontSize: 13, color: kAppTextMuted),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF3F4F6),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.badge_outlined,
                            size: 15, color: kAppTextDark),
                        const SizedBox(width: 6),
                        Text(
                          'ID: ${widget.studentIndex}',
                          style: const TextStyle(
                            fontFamily: 'monospace',
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: kAppTextDark,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 16),

            // ── Quick Metric Summary Row ──────────────────────────────────
            Row(
              children: [
                _ProfileStatCard(
                  label: 'Courses',
                  value: _isLoadingStats ? '..' : '${_classCount ?? '--'}',
                ),
                const SizedBox(width: 10),
                _ProfileStatCard(
                  label: 'Standing',
                  value: _isLoadingStats
                      ? '..'
                      : _attendanceRate == null
                          ? '--'
                          : '$_attendanceRate%',
                ),
                const SizedBox(width: 10),
                _ProfileStatCard(
                  label: 'Portrait',
                  value: u?.faceEnrolled == true ? 'Submitted' : 'Not set',
                ),
              ],
            ),

            const SizedBox(height: 22),

            // ── Security & Biometric Identity Group ───────────────────────
            const Text(
              'Security & Biometrics',
              style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: kAppTextDark),
            ),
            const SizedBox(height: 10),
            Container(
              decoration: BoxDecoration(
                color: kAppCardWhite,
                borderRadius: BorderRadius.circular(20),
                boxShadow: kCardShadow,
              ),
              child: Column(
                children: [
                  _SecurityTile(
                    icon: Icons.face_rounded,
                    title: 'Registration Portrait',
                    subtitle: _recapturePending
                        ? 'Request submitted for administrator review'
                        : u?.faceEnrolled == true
                            ? 'Registration portrait submitted'
                            : 'No registration portrait submitted',
                    statusPill: _recapturePending
                        ? 'Pending'
                        : u?.faceEnrolled == true
                            ? 'Submitted'
                            : 'Missing',
                    isPending: _recapturePending,
                    actionLabel: 'Re-capture photo',
                    onAction: _requestRecapture,
                  ),
                  const Divider(
                      height: 1, indent: 64, color: Color(0xFFF3F4F6)),
                  _SecurityTile(
                    icon: Icons.phone_android_rounded,
                    title: 'Registered Device',
                    subtitle: _deviceRebindPending
                        ? 'Request submitted for campus admin review'
                        : u?.boundDeviceId != null
                            ? 'A device ID is registered to this account'
                            : 'No device link is recorded',
                    statusPill: _deviceRebindPending
                        ? 'Submitted'
                        : u?.boundDeviceId != null
                            ? 'Linked'
                            : 'Not linked',
                    isPending: _deviceRebindPending,
                    actionLabel: 'Request new phone re-bind',
                    onAction: _requestNewPhone,
                  ),
                  const Divider(
                      height: 1, indent: 64, color: Color(0xFFF3F4F6)),
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                    child: Row(
                      children: [
                        Icon(Icons.shield_outlined,
                            color: kAppTextDark, size: 22),
                        SizedBox(width: 16),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Privacy & consent',
                                style: TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 13.5,
                                    color: kAppTextDark),
                              ),
                              SizedBox(height: 2),
                              Text(
                                'Account requests are sent to the campus attendance service.',
                                style: TextStyle(
                                    fontSize: 12, color: kAppTextMuted),
                              ),
                            ],
                          ),
                        ),
                        Icon(Icons.check_circle,
                            color: Color(0xFF10B981), size: 18),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 22),

            // ── Academic & Identity Support ───────────────────────────────
            const Text(
              'Identity Support',
              style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: kAppTextDark),
            ),
            const SizedBox(height: 10),
            Container(
              decoration: BoxDecoration(
                color: kAppCardWhite,
                borderRadius: BorderRadius.circular(20),
                boxShadow: kCardShadow,
              ),
              child: ListTile(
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
                leading: Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: const Color(0xFFF3F4F6),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(Icons.report_problem_outlined,
                      size: 20, color: kAppTextDark),
                ),
                title: const Text(
                  'Claim or Dispute Student ID',
                  style: TextStyle(
                      fontWeight: FontWeight.w600,
                      fontSize: 14,
                      color: kAppTextDark),
                ),
                subtitle: const Text(
                  'Resolve enrollment collision with campus admin',
                  style: TextStyle(fontSize: 12, color: kAppTextMuted),
                ),
                trailing: const Icon(Icons.chevron_right,
                    size: 20, color: kAppTextMuted),
              ),
            ),

            const SizedBox(height: 24),

            // ── Log Out Button ────────────────────────────────────────────
            SizedBox(
              width: double.infinity,
              height: 52,
              child: ElevatedButton.icon(
                onPressed: _logout,
                icon: const Icon(Icons.logout_rounded,
                    color: Color(0xFFDC2626), size: 19),
                label: const Text(
                  'Log out',
                  style: TextStyle(
                      color: Color(0xFFDC2626),
                      fontWeight: FontWeight.w700,
                      fontSize: 15),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFFEE2E2),
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 10),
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

// ── Metric Stat Card ──────────────────────────────────────────────────────────
class _ProfileStatCard extends StatelessWidget {
  final String label;
  final String value;
  const _ProfileStatCard({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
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
                fontSize: 18,
                fontWeight: FontWeight.w800,
                color: kAppBlack,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: const TextStyle(
                  fontSize: 11.5,
                  color: kAppTextMuted,
                  fontWeight: FontWeight.w500),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Security Tile Item ────────────────────────────────────────────────────────
class _SecurityTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final String statusPill;
  final bool isPending;
  final String actionLabel;
  final VoidCallback onAction;

  const _SecurityTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.statusPill,
    required this.isPending,
    required this.actionLabel,
    required this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, color: kAppTextDark, size: 22),
              const SizedBox(width: 14),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                      color: kAppTextDark),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(
                  color: isPending
                      ? const Color(0xFFFEF3C7)
                      : const Color(0xFFD1FAE5),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  statusPill,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: isPending
                        ? const Color(0xFF92400E)
                        : const Color(0xFF065F46),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Padding(
            padding: const EdgeInsets.only(left: 36),
            child: Text(subtitle,
                style: const TextStyle(fontSize: 12, color: kAppTextMuted)),
          ),
          const SizedBox(height: 10),
          Padding(
            padding: const EdgeInsets.only(left: 36),
            child: GestureDetector(
              onTap: onAction,
              child: Text(
                '$actionLabel →',
                style: const TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  color: kAppBlack,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
