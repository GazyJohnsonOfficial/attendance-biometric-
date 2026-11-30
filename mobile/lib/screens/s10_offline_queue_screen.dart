import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../services/offline_queue_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';

class S10OfflineQueueScreen extends StatefulWidget {
  final ApiService api;
  final String courseCode;
  final String code;
  final String indexNumber;

  const S10OfflineQueueScreen({
    super.key,
    required this.api,
    required this.courseCode,
    required this.code,
    required this.indexNumber,
  });

  @override
  State<S10OfflineQueueScreen> createState() => _S10OfflineQueueScreenState();
}

class _S10OfflineQueueScreenState extends State<S10OfflineQueueScreen> {
  bool _isRetrying = false;
  String? _statusNotice;
  bool _isSuccess = false;
  bool _hasError = false;
  List<QueuedCheckinItem> _queuedItems = [];

  @override
  void initState() {
    super.initState();
    _loadQueue();
  }

  Future<void> _loadQueue() async {
    final items = await OfflineQueueService.getAll();
    if (mounted) {
      setState(() {
        _queuedItems = items;
      });
    }
  }

  void _retrySubmission() async {
    setState(() {
      _isRetrying = true;
      _statusNotice = null;
      _isSuccess = false;
      _hasError = false;
    });

    try {
      final items = await OfflineQueueService.getAll();
      if (items.isEmpty) {
        await _loadQueue();
        if (!mounted) return;
        setState(() {
          _hasError = true;
          _statusNotice =
              'No saved check-in was found. Return to your class and complete check-in while online.';
        });
        return;
      }

      var hasReviewPending = false;
      for (final item in items) {
        final result = await OfflineQueueService.retryItem(item, widget.api);
        hasReviewPending = hasReviewPending || result.needsReview;
      }

      await _loadQueue();

      if (!mounted) return;
      setState(() {
        _isSuccess = true;
        _statusNotice = hasReviewPending
            ? 'Check-in submitted. Your lecturer must review the attendance record.'
            : 'Connection restored. Your saved check-in was submitted.';
      });
    } catch (e) {
      await _loadQueue();
      if (!mounted) return;
      setState(() {
        _isSuccess = false;
        _hasError = true;
        _statusNotice =
            'Could not retry the saved check-in: ${e.toString().replaceAll('Exception: ', '')}. The session code may have expired; contact your lecturer if retrying continues to fail.';
      });
    } finally {
      if (mounted) setState(() => _isRetrying = false);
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
                      'Offline Check-in Queue',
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
                    // ── Primary Queue Card ───────────────────────────────────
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
                                  Icons.wifi_off_rounded,
                                  color: Color(0xFFD97706),
                                  size: 22,
                                ),
                              ),
                              const SizedBox(width: 14),
                              const Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      'Check-in Saved',
                                      style: TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w700,
                                        color: kAppBlack,
                                      ),
                                    ),
                                    SizedBox(height: 2),
                                    Text(
                                      'Saved on this device',
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        color: kAppTextMuted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 16),
                          const Text(
                            'Your check-in details are saved locally. Tap retry when you have a connection. The session code may expire, so contact your lecturer if the retry is rejected.',
                            style: TextStyle(
                              fontSize: 13,
                              color: Color(0xFF4B5563),
                              height: 1.45,
                            ),
                          ),
                          const SizedBox(height: 18),

                          // Queued Session Capsule
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: const Color(0xFFF8F9FA),
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      widget.courseCode,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                        fontSize: 15,
                                        color: kAppBlack,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      'Student ID: ${widget.indexNumber}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        color: Color(0xFF6B7280),
                                      ),
                                    ),
                                  ],
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 12, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: kAppBlack,
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                  child: Text(
                                    _queuedItems.isNotEmpty
                                        ? '${_queuedItems.length} Queued'
                                        : 'Queued',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),

                    if (_statusNotice != null) ...[
                      const SizedBox(height: 16),
                      if (_hasError)
                        AppErrorState(
                          title: 'Still offline',
                          message: _statusNotice!,
                          actionLabel: 'Try Again',
                          onAction: _retrySubmission,
                        )
                      else
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(18),
                            boxShadow: kCardShadow,
                          ),
                          child: Row(
                            children: [
                              Icon(
                                _isSuccess
                                    ? Icons.check_circle_rounded
                                    : Icons.info_outline_rounded,
                                color: _isSuccess
                                    ? kAppBlack
                                    : const Color(0xFFD97706),
                                size: 20,
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Text(
                                  _statusNotice!,
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    color: Color(0xFF374151),
                                    height: 1.4,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],

                    const SizedBox(height: 20),

                    // ── Retry Button (Sleek Black Pill) ──────────────────────
                    if (!_hasError)
                      ElevatedButton.icon(
                        onPressed: _isRetrying ? null : _retrySubmission,
                        icon: _isRetrying
                            ? const SizedBox(
                                height: 18,
                                width: 18,
                                child: CircularProgressIndicator(
                                    color: Colors.white, strokeWidth: 2),
                              )
                            : const Icon(Icons.sync_rounded,
                                color: Colors.white, size: 20),
                        label: Text(
                          _isRetrying
                              ? 'Checking connection...'
                              : 'Retry Submission Now',
                          style: const TextStyle(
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

                    const SizedBox(height: 24),

                    // ── Fallback Guidance Card (PDF S10) ──────────────────────
                    Container(
                      padding: const EdgeInsets.all(18),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(20),
                        boxShadow: kCardShadow,
                      ),
                      child: const Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.battery_alert_rounded,
                                  size: 20, color: Color(0xFF6B7280)),
                              SizedBox(width: 8),
                              Text(
                                'Hardware or Battery Issue?',
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 13.5,
                                  color: kAppBlack,
                                ),
                              ),
                            ],
                          ),
                          SizedBox(height: 8),
                          Text(
                            'If your phone battery died or screen is broken during class, speak with your lecturer directly. They can verify your presence and mark an approved manual exception.',
                            style: TextStyle(
                              fontSize: 12,
                              color: Color(0xFF6B7280),
                              height: 1.45,
                            ),
                          ),
                        ],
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
