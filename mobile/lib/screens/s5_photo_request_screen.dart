import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';

class S5PhotoRequestScreen extends StatefulWidget {
  final ApiService api;
  final String studentIndex;
  final String? rosterStudentId;
  final String? lecturerName;
  final String? courseCode;
  final String? rosterEmail;

  const S5PhotoRequestScreen({
    super.key,
    required this.api,
    required this.studentIndex,
    this.rosterStudentId,
    this.lecturerName,
    this.courseCode,
    this.rosterEmail,
  });

  @override
  State<S5PhotoRequestScreen> createState() => _S5PhotoRequestScreenState();
}

class _S5PhotoRequestScreenState extends State<S5PhotoRequestScreen> {
  bool _isLoading = false;
  bool _isActionDone = false;
  String _statusMessage = '';
  bool _lastApproved = false;

  void _handleDecision(bool approved) async {
    setState(() => _isLoading = true);
    try {
      final res = await widget.api.decidePhotoRelease(
        approved: approved,
        studentIndex: widget.studentIndex,
        rosterStudentId: widget.rosterStudentId,
      );
      if (!mounted) return;
      setState(() {
        _isActionDone = true;
        _lastApproved = approved;
        _statusMessage = res['message'] ??
            (approved
                ? 'Photo release approved. Your lecturer can now verify your portrait on the class roster.'
                : 'Photo release declined. You can still check in with live selfie review.');
      });
    } catch (e) {
      if (!mounted) return;
      showAppErrorDialog(
        context,
        title: 'Photo decision was not saved',
        message: e.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: () => _handleDecision(approved),
      );
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final effectiveLecturer = widget.lecturerName ?? 'Course Instructor';
    final effectiveCourse = widget.courseCode ?? 'Enrolled Course';
    final effectiveRosterEmail = widget.rosterEmail ?? '';
    final effectiveAccountEmail = widget.api.currentUser?.email ?? '';

    return Scaffold(
      backgroundColor: kAppBg,
      body: SafeArea(
        child: Column(
          children: [
            // ── Top Navigation Bar ───────────────────────────────────────────
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: () => Navigator.pop(context),
                    child: Container(
                      width: 44,
                      height: 44,
                      decoration: const BoxDecoration(
                        shape: BoxShape.circle,
                        color: Colors.white,
                        boxShadow: kCardShadow,
                      ),
                      child: const Icon(
                        Icons.chevron_left_rounded,
                        color: kAppBlack,
                        size: 26,
                      ),
                    ),
                  ),
                  const Expanded(
                    child: Text(
                      'Photo Release Request',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                        color: kAppBlack,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  const SizedBox(width: 44), // balance spacing
                ],
              ),
            ),

            Expanded(
              child: SingleChildScrollView(
                padding:
                    const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // ── Main Card ────────────────────────────────────────────
                    Container(
                      padding: const EdgeInsets.all(22),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(22),
                        boxShadow: kCardShadow,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Container(
                                width: 44,
                                height: 44,
                                decoration: const BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: Color(0xFFF1F3F6),
                                ),
                                child: const Icon(
                                  Icons.assignment_ind_rounded,
                                  color: kAppBlack,
                                  size: 24,
                                ),
                              ),
                              const SizedBox(width: 14),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      effectiveCourse,
                                      style: const TextStyle(
                                        fontSize: 17,
                                        fontWeight: FontWeight.w700,
                                        color: kAppBlack,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      effectiveLecturer,
                                      style: const TextStyle(
                                        fontSize: 13,
                                        color: kAppTextMuted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFF3F4F6),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  'ID: ${widget.studentIndex}',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: Color(0xFF4B5563),
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 18),
                          const Divider(height: 1, color: Color(0xFFF1F3F6)),
                          const SizedBox(height: 18),
                          const Text(
                            'The instructor uploaded a class roster matching your index number, but with an unverified or alternate email address.',
                            style: TextStyle(
                              fontSize: 13.5,
                              color: Color(0xFF4B5563),
                              height: 1.45,
                            ),
                          ),
                          const SizedBox(height: 16),

                          // Email Comparison Pill Box
                          Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: const Color(0xFFF8F9FA),
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    const Icon(Icons.mail_outline_rounded,
                                        size: 16, color: Color(0xFF6B7280)),
                                    const SizedBox(width: 8),
                                    const Text(
                                      'Roster Email:',
                                      style: TextStyle(
                                          fontSize: 12,
                                          color: Color(0xFF6B7280)),
                                    ),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        effectiveRosterEmail,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w500,
                                            color: Color(0xFF374151)),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Row(
                                  children: [
                                    const Icon(
                                        Icons.check_circle_outline_rounded,
                                        size: 16,
                                        color: kAppBlack),
                                    const SizedBox(width: 8),
                                    const Text(
                                      'Verified Account:',
                                      style: TextStyle(
                                          fontSize: 12,
                                          color: Color(0xFF6B7280)),
                                    ),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        effectiveAccountEmail,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                            color: kAppBlack),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),

                          const SizedBox(height: 16),
                          const Text(
                            'If approved, your verified profile portrait, name, and phone number will be linked to this lecturer\'s attendance roster.',
                            style: TextStyle(
                              fontSize: 12,
                              color: Color(0xFF6B7280),
                              height: 1.4,
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 18),

                    // ── Ghana Act 843 Privacy Note ────────────────────────────
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 16, vertical: 12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        boxShadow: kCardShadow,
                      ),
                      child: const Row(
                        children: [
                          Icon(Icons.verified_user_outlined,
                              size: 20, color: kAppBlack),
                          SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Consent governed under Ghana Data Protection Act 2012 (Act 843). You may revoke release at any time.',
                              style: TextStyle(
                                  fontSize: 11.5,
                                  color: Color(0xFF6B7280),
                                  height: 1.35),
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 24),

                    // ── Actions ──────────────────────────────────────────────
                    if (!_isActionDone) ...[
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _isLoading
                                  ? null
                                  : () => _handleDecision(false),
                              style: OutlinedButton.styleFrom(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 16),
                                side:
                                    const BorderSide(color: Color(0xFFE5E7EB)),
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(28)),
                              ),
                              child: const Text(
                                'Decline',
                                style: TextStyle(
                                  color: Color(0xFF4B5563),
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: ElevatedButton(
                              onPressed: _isLoading
                                  ? null
                                  : () => _handleDecision(true),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: kAppBlack,
                                foregroundColor: Colors.white,
                                elevation: 0,
                                padding:
                                    const EdgeInsets.symmetric(vertical: 16),
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(28)),
                              ),
                              child: _isLoading
                                  ? const SizedBox(
                                      width: 20,
                                      height: 20,
                                      child: CircularProgressIndicator(
                                          strokeWidth: 2, color: Colors.white),
                                    )
                                  : const Text(
                                      'Approve',
                                      style: TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      Center(
                        child: TextButton(
                          onPressed: () => Navigator.pop(context),
                          child: const Text(
                            'Not your class? Report identity dispute',
                            style: TextStyle(
                              color: Color(0xFFEF4444),
                              fontSize: 12.5,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ),
                      ),
                    ] else ...[
                      Container(
                        padding: const EdgeInsets.all(18),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(20),
                          boxShadow: kCardShadow,
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 38,
                              height: 38,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: _lastApproved
                                    ? kAppBlack
                                    : const Color(0xFFEF4444),
                              ),
                              child: Icon(
                                _lastApproved
                                    ? Icons.check_rounded
                                    : Icons.close_rounded,
                                color: Colors.white,
                                size: 20,
                              ),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Text(
                                _statusMessage,
                                style: const TextStyle(
                                  color: Color(0xFF1F2937),
                                  fontSize: 13,
                                  fontWeight: FontWeight.w500,
                                  height: 1.4,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 20),
                      ElevatedButton(
                        onPressed: () => Navigator.pop(context),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: kAppBlack,
                          foregroundColor: Colors.white,
                          elevation: 0,
                          minimumSize: const Size.fromHeight(52),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(28)),
                        ),
                        child: const Text(
                          'Return to My Classes',
                          style: TextStyle(
                              fontSize: 15, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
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
