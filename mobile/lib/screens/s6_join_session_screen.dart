import 'dart:async';
import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import '../widgets/floating_pill_nav.dart';
import '../widgets/qr_scanner_sheet.dart';
import 's7_selfie_liveness_screen.dart';

class S6JoinSessionScreen extends StatefulWidget {
  final ApiService api;
  final EnrolledClass enrolledClass;
  final String studentIndex;
  final String? initialCode;
  final ValueChanged<int>? onTabChanged;

  const S6JoinSessionScreen({
    super.key,
    required this.api,
    required this.enrolledClass,
    required this.studentIndex,
    this.initialCode,
    this.onTabChanged,
  });

  @override
  State<S6JoinSessionScreen> createState() => _S6JoinSessionScreenState();
}

class _S6JoinSessionScreenState extends State<S6JoinSessionScreen> {
  final _codeController = TextEditingController();
  bool _isLoading = false;
  String? _qrPayload;
  String? _errorMessage;
  String? _historyError;
  Timer? _clockTimer;
  DateTime _now = DateTime.now();
  List<AttendanceHistoryRecord> _records = [];
  String _recordPeriod = 'All time';

  List<AttendanceHistoryRecord> get _filteredRecords {
    final now = DateTime.now();
    return _records.where((record) {
      final date = record.date.toLocal();
      switch (_recordPeriod) {
        case 'This month':
          return date.year == now.year && date.month == now.month;
        case 'Last 30 days':
          return !date.isBefore(now.subtract(const Duration(days: 30)));
        default:
          return true;
      }
    }).toList();
  }

  @override
  void initState() {
    super.initState();
    if (widget.initialCode != null) {
      _codeController.text = widget.initialCode!;
    }
    _clockTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() => _now = DateTime.now());
    });
    _loadLogs();
  }

  void _loadLogs() async {
    try {
      final data = await widget.api.getAttendanceHistory();
      final rawList = data['records'] as List? ?? [];
      if (!mounted) return;
      setState(() {
        _historyError = null;
        _records =
            rawList.map((r) => AttendanceHistoryRecord.fromJson(r)).toList();
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _historyError = e.toString().replaceAll('Exception: ', '');
      });
    }
  }

  @override
  void dispose() {
    _clockTimer?.cancel();
    _codeController.dispose();
    super.dispose();
  }

  String get _timeString {
    final h = _now.hour.toString().padLeft(2, '0');
    final m = _now.minute.toString().padLeft(2, '0');
    return '$h.$m';
  }

  String _formatDate(DateTime d) {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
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
      'Dec'
    ];
    return '${days[d.weekday - 1]}, ${d.day} ${months[d.month - 1]}';
  }

  String _formatTime(DateTime d) {
    final local = d.toLocal();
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

  void _showIdentityConfirmation() {
    final code = _codeController.text.trim();
    if (code.isEmpty && _qrPayload == null) {
      setState(() => _errorMessage =
          'Enter the 6-character session code shown on the projector.');
      return;
    }
    setState(() => _errorMessage = null);

    final rawName = widget.api.currentUser?.fullName.trim() ?? '';
    final displayName = rawName.isNotEmpty ? rawName : 'Student';
    final session = widget.enrolledClass.activeSession;

    showModalBottomSheet(
      context: context,
      backgroundColor: kAppCardWhite,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: const Color(0xFFE5E7EB),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: const BoxDecoration(
                      color: kAppBlackHalo,
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.verified_user_outlined,
                        color: kAppBlack, size: 22),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Confirm Identity',
                          style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                              color: kAppTextDark),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Marking attendance as $displayName, ${widget.studentIndex}',
                          style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w600,
                              color: kAppTextDark),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFFF9FAFB),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${widget.enrolledClass.courseCode} · ${widget.enrolledClass.courseTitle}',
                      style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: kAppTextDark),
                    ),
                    if (session != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        '${session.venue} · Session ${session.id}',
                        style:
                            const TextStyle(fontSize: 12, color: kAppTextMuted),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 20),
              ElevatedButton(
                onPressed: () {
                  Navigator.pop(ctx);
                  _proceedToLiveness();
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: kAppBlack,
                  foregroundColor: Colors.white,
                  elevation: 0,
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(28)),
                ),
                child: const Text('Continue',
                    style:
                        TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Cancel',
                    style: TextStyle(
                        color: kAppTextMuted, fontWeight: FontWeight.w600)),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _proceedToLiveness() async {
    final code = _codeController.text.trim();
    final qrPayload = _qrPayload;
    if (code.isEmpty && qrPayload == null) {
      setState(() => _errorMessage =
          'Enter the 6-character session code shown on the projector.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final challenge = await widget.api.startCheckin(
        code: code.isEmpty ? null : code,
        qrPayload: qrPayload,
        deviceId: widget.api.currentUser?.boundDeviceId,
      );
      if (!mounted) return;
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => S7SelfieLivenessScreen(
            api: widget.api,
            challenge: challenge,
            studentIndex: widget.studentIndex,
            enrolledClass: widget.enrolledClass,
            enteredCode: code.isEmpty ? 'QR scan' : code,
          ),
        ),
      );
    } catch (e) {
      setState(
          () => _errorMessage = e.toString().replaceAll('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _openQrScanner() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => QrScannerSheet(
        onScanned: (scannedValue) {
          Navigator.pop(ctx);
          final raw = scannedValue.trim();
          final scannedUri = Uri.tryParse(raw);
          if (scannedUri != null && scannedUri.hasScheme) {
            setState(() {
              _errorMessage =
                  'This is a web quick-scan link. Scan the “Student App Token” QR or enter the session code.';
            });
            return;
          }
          setState(() {
            if (raw.length > 10) {
              _qrPayload = raw;
              _codeController.clear();
            } else {
              _qrPayload = null;
              _codeController.text = raw;
            }
          });
          _showIdentityConfirmation();
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kAppBg,
      extendBody: true,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 110),
          children: [
            // ── Top Bar (Exact Match Image 2) ─────────────────────────────
            Row(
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
                    'Attendance',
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
                  child: const Icon(Icons.more_horiz,
                      size: 20, color: kAppTextDark),
                ),
              ],
            ),

            const SizedBox(height: 26),

            // ── Big Circular Clock-In Button with Halo (Exact Match Image 2)
            Center(
              child: GestureDetector(
                onTap: _isLoading
                    ? null
                    : () {
                        if (_codeController.text.trim().isEmpty) {
                          _openQrScanner();
                        } else {
                          _showIdentityConfirmation();
                        }
                      },
                child: Container(
                  width: 180,
                  height: 180,
                  padding: const EdgeInsets.all(12),
                  decoration: const BoxDecoration(
                    shape: BoxShape.circle,
                    color: kAppBlackHalo,
                  ),
                  child: Container(
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: const RadialGradient(
                        center: Alignment(-0.2, -0.3),
                        radius: 1.0,
                        colors: [
                          Color(0xFF374151),
                          Color(0xFF1F2937),
                          kAppBlack
                        ],
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.35),
                          blurRadius: 28,
                          offset: const Offset(0, 10),
                        ),
                      ],
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        if (_isLoading)
                          const SizedBox(
                            width: 32,
                            height: 32,
                            child: CircularProgressIndicator(
                                color: Colors.white, strokeWidth: 2.5),
                          )
                        else
                          const Icon(Icons.touch_app_outlined,
                              color: Colors.white, size: 44),
                        const SizedBox(height: 8),
                        const Text(
                          'Check In',
                          style: TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w700,
                              fontSize: 16),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),

            const SizedBox(height: 20),

            // ── Live Time Display + Office Subtitle (Exact Match Image 2) ──
            Center(
              child: Text(
                _timeString,
                style: const TextStyle(
                  fontSize: 34,
                  fontWeight: FontWeight.w800,
                  color: kAppTextDark,
                  letterSpacing: 0.5,
                ),
              ),
            ),
            const SizedBox(height: 4),
            const Center(
              child: Text(
                'GPS confirms you are within the lecture hall geofence',
                style: TextStyle(fontSize: 12.5, color: kAppTextMuted),
              ),
            ),

            const SizedBox(height: 22),

            // ── 4-Column Session Details Card ─────────────────────────────
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 18),
              decoration: BoxDecoration(
                color: kAppCardWhite,
                borderRadius: BorderRadius.circular(20),
                boxShadow: kCardShadow,
              ),
              child: Builder(
                builder: (_) {
                  final session = widget.enrolledClass.activeSession;
                  final closesLabel = session != null
                      ? '${session.closesAt.hour.toString().padLeft(2, '0')}:${session.closesAt.minute.toString().padLeft(2, '0')}'
                      : '--';
                  final sessionShort = session != null && session.id.isNotEmpty
                      ? (session.id.length > 8
                          ? session.id.substring(0, 8)
                          : session.id)
                      : '--';
                  return Row(
                    children: [
                      _AttendStatCol(
                          label: 'Course',
                          value: widget.enrolledClass.courseCode),
                      _AttendStatCol(
                          label: 'Room', value: session?.venue ?? '--'),
                      _AttendStatCol(label: 'Closes', value: closesLabel),
                      _AttendStatCol(label: 'Session', value: sessionShort),
                    ],
                  );
                },
              ),
            ),

            const SizedBox(height: 18),

            if (_errorMessage != null) ...[
              AppErrorState(
                title: 'Could not join this session',
                message: _errorMessage!,
                actionLabel: 'Got it',
                onAction: () => setState(() => _errorMessage = null),
              ),
              const SizedBox(height: 14),
            ],

            // ── Session Code Input Card ───────────────────────────────────
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: kAppCardWhite,
                borderRadius: BorderRadius.circular(20),
                boxShadow: kCardShadow,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Expanded(
                        child: Text(
                          'Session Code',
                          style: TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 14,
                              color: kAppTextDark),
                        ),
                      ),
                      GestureDetector(
                        onTap: _openQrScanner,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 6),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF1F3F6),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.qr_code_scanner,
                                  size: 14, color: kAppBlack),
                              SizedBox(width: 4),
                              Text('Scan QR',
                                  style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                      color: kAppBlack)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _codeController,
                    textAlign: TextAlign.center,
                    textCapitalization: TextCapitalization.characters,
                    textInputAction: TextInputAction.done,
                    onSubmitted: (_) => _showIdentityConfirmation(),
                    onChanged: (value) {
                      if (value.isNotEmpty && _qrPayload != null) {
                        setState(() => _qrPayload = null);
                      }
                    },
                    style: const TextStyle(
                      fontSize: 20,
                      letterSpacing: 6,
                      fontWeight: FontWeight.bold,
                      color: kAppTextDark,
                    ),
                    decoration: InputDecoration(
                      hintText: 'Enter 6-character code',
                      hintStyle: const TextStyle(
                          color: Color(0xFFD1D5DB), letterSpacing: 4),
                      filled: true,
                      fillColor: const Color(0xFFF9FAFB),
                      contentPadding: const EdgeInsets.symmetric(vertical: 12),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide.none,
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide:
                            const BorderSide(color: kAppBlack, width: 1.5),
                      ),
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // ── Attendance Log Section (Exact Match Image 2) ───────────────
            Row(
              children: [
                const Text(
                  'Attendance Log',
                  style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                      color: kAppTextDark),
                ),
                const Spacer(),
                PopupMenuButton<String>(
                  onSelected: (period) =>
                      setState(() => _recordPeriod = period),
                  itemBuilder: (context) => const [
                    PopupMenuItem(value: 'All time', child: Text('All time')),
                    PopupMenuItem(
                        value: 'This month', child: Text('This month')),
                    PopupMenuItem(
                        value: 'Last 30 days', child: Text('Last 30 days')),
                  ],
                  child: Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    decoration: BoxDecoration(
                      color: kAppCardWhite,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: const Color(0xFFE5E7EB)),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_recordPeriod,
                            style: const TextStyle(
                                fontSize: 12,
                                color: Color(0xFF374151),
                                fontWeight: FontWeight.w500)),
                        const SizedBox(width: 4),
                        const Icon(Icons.keyboard_arrow_down,
                            size: 16, color: kAppTextMuted),
                      ],
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),

            // Grey Table Header (Exact Match Image 2)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11),
              decoration: BoxDecoration(
                color: kAppTableHeader,
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Row(
                children: [
                  Expanded(
                      flex: 3,
                      child: Text('Date',
                          style: TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w600))),
                  Expanded(
                      flex: 2,
                      child: Text('Check-In',
                          style: TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w600))),
                  Expanded(
                      flex: 2,
                      child: Text('Status',
                          style: TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w600))),
                  Expanded(
                      flex: 2,
                      child: Text('Duration',
                          style: TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w600),
                          textAlign: TextAlign.right)),
                ],
              ),
            ),

            if (_historyError != null)
              AppErrorState(
                title: 'Recent attendance could not load',
                message: _historyError!,
                actionLabel: 'Try Again',
                onAction: _loadLogs,
              )
            else if (_filteredRecords.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(
                  child: Text('No attendance records for this period',
                      style: TextStyle(fontSize: 13, color: kAppTextMuted)),
                ),
              )
            else
              Container(
                margin: const EdgeInsets.only(top: 4),
                decoration: BoxDecoration(
                  color: kAppCardWhite,
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: kCardShadow,
                ),
                child: Column(
                  children: _filteredRecords.take(6).map((r) {
                    final isPresent = r.status == 'present';
                    final markedAt = r.markedAt ?? r.date;
                    return Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 16, vertical: 13),
                      decoration: const BoxDecoration(
                        border: Border(
                            bottom: BorderSide(color: Color(0xFFF3F4F6))),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            flex: 3,
                            child: Text(
                              _formatDate(r.date),
                              style: const TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w600,
                                  color: kAppTextDark),
                            ),
                          ),
                          Expanded(
                            flex: 2,
                            child: Text(
                              _formatTime(markedAt),
                              style: const TextStyle(
                                  fontSize: 12.5, color: Color(0xFF374151)),
                            ),
                          ),
                          Expanded(
                            flex: 2,
                            child: Text(
                              _statusLabel(r.status),
                              style: TextStyle(
                                fontSize: 12.5,
                                color: isPresent
                                    ? kAppBlack
                                    : r.status == 'late'
                                        ? const Color(0xFFEF6C00)
                                        : const Color(0xFF9CA3AF),
                              ),
                            ),
                          ),
                          const Expanded(
                            flex: 2,
                            child: Text(
                              '--',
                              textAlign: TextAlign.right,
                              style: TextStyle(
                                  fontSize: 12.5, color: Color(0xFF374151)),
                            ),
                          ),
                        ],
                      ),
                    );
                  }).toList(),
                ),
              ),
          ],
        ),
      ),
      bottomNavigationBar: FloatingPillNav(
        currentIndex: 1,
        onTap: (i) {
          if (i == 0) {
            Navigator.pop(context);
          } else if (widget.onTabChanged != null) {
            Navigator.pop(context);
            widget.onTabChanged!(i);
          }
        },
      ),
    );
  }
}

class _AttendStatCol extends StatelessWidget {
  final String label;
  final String value;
  const _AttendStatCol({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Text(label,
              style: const TextStyle(fontSize: 11, color: kAppTextMuted)),
          const SizedBox(height: 6),
          Text(
            value,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w700,
              color: kAppTextDark,
            ),
          ),
        ],
      ),
    );
  }
}
