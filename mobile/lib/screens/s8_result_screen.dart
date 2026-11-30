import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import 's4_my_classes_screen.dart';

class S8ResultScreen extends StatefulWidget {
  final CheckinResult result;
  final String courseCode;
  final String studentIndex;
  final ApiService api;

  const S8ResultScreen({
    super.key,
    required this.result,
    required this.courseCode,
    required this.studentIndex,
    required this.api,
  });

  @override
  State<S8ResultScreen> createState() => _S8ResultScreenState();
}

class _S8ResultScreenState extends State<S8ResultScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _animController;
  late final Animation<double> _scaleAnim;
  late final Animation<double> _fadeAnim;

  @override
  void initState() {
    super.initState();
    _animController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 600),
    );

    _scaleAnim = Tween<double>(begin: 0.8, end: 1.0).animate(
      CurvedAnimation(parent: _animController, curve: Curves.easeOutBack),
    );

    _fadeAnim = Tween<double>(begin: 0.0, end: 1.0).animate(
      CurvedAnimation(parent: _animController, curve: Curves.easeOut),
    );

    _animController.forward();
  }

  @override
  void dispose() {
    _animController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isPresent = widget.result.isPresent;
    final isLate =
        widget.result.isLate || widget.result.reasons.contains('LATE');
    final needsReview = widget.result.needsReview;
    final hour = widget.result.markedAt.hour.toString().padLeft(2, '0');
    final minute = widget.result.markedAt.minute.toString().padLeft(2, '0');

    // Colour tokens per state
    final badgeColor = isPresent
        ? kAppBlack
        : isLate
            ? const Color(0xFFEF6C00)
            : const Color(0xFFFEF3C7);
    final badgeShadow = isPresent
        ? Colors.black.withValues(alpha: 0.25)
        : isLate
            ? const Color(0xFFEF6C00).withValues(alpha: 0.25)
            : const Color(0xFFF59E0B).withValues(alpha: 0.25);
    final badgeIcon = isPresent
        ? Icons.check_rounded
        : isLate
            ? Icons.access_time_rounded
            : Icons.hourglass_top_rounded;
    final badgeIconColor =
        (isPresent || isLate) ? Colors.white : const Color(0xFFD97706);
    final headlineText = isPresent
        ? 'Attendance Marked'
        : isLate
            ? needsReview
                ? 'Late Arrival — Review Required'
                : 'Late Arrival Recorded'
            : needsReview
                ? 'Sent for Review'
                : 'Attendance Status';
    final attendanceLabel = isLate
        ? 'Late Arrival'
        : needsReview
            ? 'Review Pending'
            : 'On Time';

    return Scaffold(
      backgroundColor: kAppBg,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 16),
              const Spacer(),

              // ── Hero Animated Status Badge ─────────────────────────────────
              ScaleTransition(
                scale: _scaleAnim,
                child: FadeTransition(
                  opacity: _fadeAnim,
                  child: Column(
                    children: [
                      Container(
                        width: 90,
                        height: 90,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: badgeColor,
                          boxShadow: [
                            BoxShadow(
                              color: badgeShadow,
                              blurRadius: 24,
                              offset: const Offset(0, 8),
                            ),
                          ],
                        ),
                        child: Center(
                          child: Icon(
                            badgeIcon,
                            size: 46,
                            color: badgeIconColor,
                          ),
                        ),
                      ),
                      const SizedBox(height: 22),
                      Text(
                        headlineText,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 26,
                          fontWeight: FontWeight.w800,
                          color: kAppBlack,
                          letterSpacing: -0.6,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 6),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF1F3F6),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Text(
                          '${widget.courseCode}  ·  $hour:$minute  ·  $attendanceLabel',
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFF4B5563),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              const SizedBox(height: 32),

              // ── Verification Checklist Card (PDF S8) ───────────────────────
              FadeTransition(
                opacity: _fadeAnim,
                child: Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(22),
                    boxShadow: kCardShadow,
                  ),
                  child: Column(
                    children: [
                      _buildCheckItem(
                        icon: Icons.fact_check_outlined,
                        title: 'Attendance record',
                        subtitle: widget.result.message,
                        ok: true,
                      ),
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 12),
                        child: Divider(height: 1, color: Color(0xFFF1F3F6)),
                      ),
                      _buildCheckItem(
                        icon: Icons.face_rounded,
                        title: 'Identity match',
                        subtitle:
                            'Automated face matching is not configured; lecturer review is required.',
                        ok: false,
                      ),
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 12),
                        child: Divider(height: 1, color: Color(0xFFF1F3F6)),
                      ),
                      _buildCheckItem(
                        icon: Icons.near_me_rounded,
                        title: 'Location signal',
                        subtitle: widget.result.reasons.any((reason) =>
                                reason == 'GEO_OUTSIDE' ||
                                reason == 'GEO_LOW_ACCURACY' ||
                                reason == 'MOCK_LOCATION')
                            ? 'Location needs lecturer review.'
                            : 'Location signal submitted with the check-in.',
                        ok: !widget.result.reasons.any((reason) =>
                            reason == 'GEO_OUTSIDE' ||
                            reason == 'GEO_LOW_ACCURACY' ||
                            reason == 'MOCK_LOCATION'),
                      ),
                    ],
                  ),
                ),
              ),

              if (!isPresent) ...[
                const SizedBox(height: 16),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: isLate
                        ? const Color(0xFFFFF3E0)
                        : const Color(0xFFFFFBEB),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: isLate
                          ? const Color(0xFFFFB74D)
                          : const Color(0xFFFDE68A),
                    ),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        isLate
                            ? Icons.access_time_rounded
                            : Icons.info_outline_rounded,
                        color: isLate
                            ? const Color(0xFFEF6C00)
                            : const Color(0xFFD97706),
                        size: 20,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          widget.result.message.isNotEmpty
                              ? widget.result.message
                              : isLate
                                  ? 'You arrived after the cutoff but attendance has been accepted as a late arrival.'
                                  : 'Your selfie was flagged for quick manual confirmation by your lecturer.',
                          style: TextStyle(
                            color: isLate
                                ? const Color(0xFFBF360C)
                                : const Color(0xFF92400E),
                            fontSize: 12,
                            height: 1.35,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],

              const Spacer(),

              // ── Sleek Black Done Button ────────────────────────────────────
              ElevatedButton(
                onPressed: () {
                  Navigator.pushAndRemoveUntil(
                    context,
                    MaterialPageRoute(
                      builder: (_) => S4MyClassesScreen(
                        api: widget.api,
                        studentIndex: widget.studentIndex,
                        user: widget.api.currentUser,
                      ),
                    ),
                    (route) => false,
                  );
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: kAppBlack,
                  foregroundColor: Colors.white,
                  elevation: 0,
                  minimumSize: const Size.fromHeight(54),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(28)),
                  shadowColor: Colors.black.withValues(alpha: 0.3),
                ),
                child: const Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      'Done',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        letterSpacing: -0.2,
                      ),
                    ),
                    SizedBox(width: 6),
                    Icon(Icons.arrow_forward_rounded, size: 18),
                  ],
                ),
              ),
              const SizedBox(height: 12),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildCheckItem({
    required IconData icon,
    required String title,
    required String subtitle,
    required bool ok,
  }) {
    return Row(
      children: [
        Container(
          width: 38,
          height: 38,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: ok ? const Color(0xFFF1F3F6) : const Color(0xFFFEF3C7),
          ),
          child: Icon(
            icon,
            size: 20,
            color: ok ? kAppBlack : const Color(0xFFD97706),
          ),
        ),
        const SizedBox(width: 14),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 13.5,
                  color: kAppBlack,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: TextStyle(
                  fontSize: 12,
                  color: ok ? const Color(0xFF4B5563) : const Color(0xFF92400E),
                ),
              ),
            ],
          ),
        ),
        Container(
          width: 26,
          height: 26,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: ok ? kAppBlack : const Color(0xFFFEF3C7),
          ),
          child: Icon(
            ok ? Icons.check_rounded : Icons.access_time_rounded,
            size: 15,
            color: ok ? Colors.white : const Color(0xFFD97706),
          ),
        ),
      ],
    );
  }
}
