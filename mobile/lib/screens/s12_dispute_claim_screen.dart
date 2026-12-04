import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';

class S12DisputeClaimScreen extends StatefulWidget {
  final ApiService api;
  final String indexNumber;
  final String email;
  final String fullName;

  const S12DisputeClaimScreen({
    super.key,
    required this.api,
    required this.indexNumber,
    required this.email,
    required this.fullName,
  });

  @override
  State<S12DisputeClaimScreen> createState() => _S12DisputeClaimScreenState();
}

class _S12DisputeClaimScreenState extends State<S12DisputeClaimScreen> {
  final _reasonController = TextEditingController(
    text:
        'I am the registered student for this index number. The previous registration was done without my authorization.',
  );
  bool _isSubmitting = false;
  bool _claimSubmitted = false;

  @override
  void dispose() {
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _submitClaim() async {
    final reason = _reasonController.text.trim();
    if (reason.isEmpty) {
      await showAppErrorDialog(
        context,
        title: 'Claim details required',
        message: 'Please explain your identity claim.',
      );
      return;
    }

    setState(() {
      _isSubmitting = true;
    });

    try {
      await widget.api.claimIndexNumber(
        indexNumber: widget.indexNumber,
        email: widget.email,
        fullName: widget.fullName,
        reason: reason,
      );
      setState(() => _claimSubmitted = true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _isSubmitting = false);
      await showAppErrorDialog(
        context,
        title: 'Claim could not be submitted',
        message: e.toString().replaceAll('Exception: ', ''),
      );
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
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
                      'Identity Dispute',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                        color: kAppBlack,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  const SizedBox(width: 44),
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
                    // ── Primary Dispute Warning Card ─────────────────────────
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
                                  color: Color(0xFFFEF3C7),
                                ),
                                child: const Icon(
                                  Icons.warning_amber_rounded,
                                  color: Color(0xFFD97706),
                                  size: 24,
                                ),
                              ),
                              const SizedBox(width: 14),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text(
                                      'Index Already Registered',
                                      style: TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w700,
                                        color: kAppBlack,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      'Index Number: ${widget.indexNumber}',
                                      style: const TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w600,
                                        color: Color(0xFFD97706),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 16),
                          Text(
                            'Student Index ${widget.indexNumber} is already associated with an existing active profile.',
                            style: const TextStyle(
                              fontSize: 13,
                              color: Color(0xFF4B5563),
                              height: 1.45,
                            ),
                          ),
                          const SizedBox(height: 12),
                          const Text(
                            'If this is your legal identity, file a verified claim below. Campus administration will review your Student ID and resolve ownership in person.',
                            style: TextStyle(
                              fontSize: 12,
                              color: Color(0xFF6B7280),
                              height: 1.4,
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 16),

                    if (!_claimSubmitted) ...[
                      // Claim Input Card
                      Container(
                        padding: const EdgeInsets.all(20),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(22),
                          boxShadow: kCardShadow,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'Explanation for Campus Administrator',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: kAppBlack,
                              ),
                            ),
                            const SizedBox(height: 10),
                            TextField(
                              controller: _reasonController,
                              maxLines: 4,
                              style: const TextStyle(
                                  fontSize: 13, color: kAppBlack, height: 1.4),
                              decoration: InputDecoration(
                                hintText:
                                    'Explain why you are the rightful owner of this student index...',
                                hintStyle: const TextStyle(
                                    fontSize: 12.5, color: Color(0xFF9CA3AF)),
                                filled: true,
                                fillColor: const Color(0xFFF8F9FA),
                                contentPadding: const EdgeInsets.all(16),
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(16),
                                  borderSide: BorderSide.none,
                                ),
                                enabledBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(16),
                                  borderSide: BorderSide.none,
                                ),
                                focusedBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(16),
                                  borderSide: const BorderSide(
                                      color: kAppBlack, width: 1.5),
                                ),
                              ),
                            ),
                            const SizedBox(height: 12),
                            if (widget.fullName.isNotEmpty) ...[
                              Text(
                                'Claimant: ${widget.fullName} (${widget.email})',
                                style: const TextStyle(
                                    fontSize: 11.5, color: Color(0xFF6B7280)),
                              ),
                            ],
                          ],
                        ),
                      ),

                      const SizedBox(height: 20),

                      // Submit Button (Sleek Black Pill)
                      ElevatedButton.icon(
                        onPressed: _isSubmitting ? null : _submitClaim,
                        icon: _isSubmitting
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                    color: Colors.white, strokeWidth: 2),
                              )
                            : const Icon(Icons.shield_rounded,
                                color: Colors.white, size: 20),
                        label: const Text(
                          'This Index Number Is Mine',
                          style: TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -0.2,
                          ),
                        ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: kAppBlack,
                          foregroundColor: Colors.white,
                          elevation: 0,
                          minimumSize: const Size.fromHeight(54),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(28)),
                        ),
                      ),

                      const SizedBox(height: 12),

                      OutlinedButton(
                        onPressed: () => Navigator.pop(context),
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          side: const BorderSide(color: Color(0xFFE5E7EB)),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(28)),
                        ),
                        child: const Text(
                          'Cancel & Try a Different Index',
                          style: TextStyle(
                            color: Color(0xFF4B5563),
                            fontSize: 13.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      const SizedBox(height: 4),
                      TextButton(
                        onPressed: () =>
                            Navigator.of(context).pushNamedAndRemoveUntil(
                          '/login',
                          (route) => false,
                        ),
                        child: const Text('Already registered? Go to Sign In'),
                      ),
                    ] else ...[
                      // Submitted Confirmation Card
                      Container(
                        padding: const EdgeInsets.all(22),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(22),
                          boxShadow: kCardShadow,
                        ),
                        child: Column(
                          children: [
                            Container(
                              width: 54,
                              height: 54,
                              decoration: const BoxDecoration(
                                shape: BoxShape.circle,
                                color: kAppBlack,
                              ),
                              child: const Icon(
                                Icons.check_rounded,
                                color: Colors.white,
                                size: 28,
                              ),
                            ),
                            const SizedBox(height: 16),
                            const Text(
                              'Dispute Case Logged',
                              style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w800,
                                color: kAppBlack,
                                letterSpacing: -0.4,
                              ),
                            ),
                            const SizedBox(height: 8),
                            const Text(
                              'Attendance registration is temporarily locked for this index number while campus administration verifies ownership.\n\nYour lecturer has been notified to record your presence manually under administrative exception.',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 13,
                                color: Color(0xFF4B5563),
                                height: 1.45,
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
                          minimumSize: const Size.fromHeight(54),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(28)),
                        ),
                        child: const Text(
                          'Return to Login',
                          style: TextStyle(
                              fontSize: 15, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],

                    const SizedBox(height: 20),

                    // Act 843 notice
                    const Center(
                      child: Text(
                        'Ghana Data Protection Act 2012 (Act 843) compliant · Tamper-proof audit logs',
                        textAlign: TextAlign.center,
                        style:
                            TextStyle(fontSize: 11, color: Color(0xFF9CA3AF)),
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
