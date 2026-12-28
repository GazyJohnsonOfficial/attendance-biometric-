import 'dart:async';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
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
    return '$h:$m';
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
    final local = d.toLocal();
    return '${days[local.weekday - 1]}, ${local.day} ${months[local.month - 1]}';
  }

  String _formatTime(DateTime d) {
    final local = d.toLocal();
    return '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}';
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
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 14, 24, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: const Color(0xFFE2E8F0),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Row(
                children: [
                  Container(
                    width: 46,
                    height: 46,
                    decoration: BoxDecoration(
                      color: const Color(0xFFEFF6FF),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: const Icon(Icons.verified_user_outlined,
                        color: kAppRoyalBlue, size: 22),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Confirm Identity',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: kAppDeepNavy,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Marking attendance as $displayName, ${widget.studentIndex}',
                          style: const TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w600,
                            color: kAppTextDark,
                          ),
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
                  color: const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${widget.enrolledClass.courseCode} · ${widget.enrolledClass.courseTitle}',
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: kAppDeepNavy,
                      ),
                    ),
                    if (session != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        '${session.venue} · Session ${session.id}',
                        style: const TextStyle(
                          fontSize: 12,
                          color: kAppTextMuted,
                        ),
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
                  backgroundColor: kAppDeepNavy,
                  foregroundColor: Colors.white,
                  elevation: 0,
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(28)),
                ),
                child: const Text(
                  'Continue',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                ),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text(
                  'Cancel',
                  style: TextStyle(
                      color: kAppTextMuted, fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<Position?> _tryPrefetchPosition() async {
    try {
      final enabled = await Geolocator.isLocationServiceEnabled();
      if (!enabled) {
        throw Exception(
          'Turn on location services before starting check-in.',
        );
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        throw Exception(
          'Allow location access so we can confirm you are inside the classroom geofence.',
        );
      }
      return await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
        timeLimit: const Duration(seconds: 6),
      );
    } on TimeoutException {
      // Allow moving to camera where a fuller 10s GPS lock will be retried.
      return null;
    }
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
      final prePos = await _tryPrefetchPosition();
      final challenge = await widget.api.startCheckin(
        code: code.isEmpty ? null : code,
        qrPayload: qrPayload,
        deviceId: widget.api.currentUser?.boundDeviceId,
        latitude: prePos?.latitude,
        longitude: prePos?.longitude,
        accuracyM: prePos?.accuracy,
        mockLocation: prePos?.isMocked ?? false,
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
    } on ApiNetworkException catch (e) {
      if (!mounted) return;
      setState(() => _errorMessage = e.message);
      showAppErrorDialog(
        context,
        title: 'Internet Connection Required',
        message:
            '${e.message} Attendance check-in cannot proceed while offline.',
      );
    } catch (e) {
      if (!mounted) return;
      final clean = e.toString().replaceAll('Exception: ', '');
      setState(() => _errorMessage = clean);
      showAppErrorDialog(
        context,
        title: 'Cannot Start Check-In',
        message: clean,
      );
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
    final session = widget.enrolledClass.activeSession;
    final closesLabel = session != null
        ? '${session.closesAt.hour.toString().padLeft(2, '0')}:${session.closesAt.minute.toString().padLeft(2, '0')}'
        : '--';
    final sessionShort = session != null && session.id.isNotEmpty
        ? (session.id.length > 8 ? session.id.substring(0, 8) : session.id)
        : '--';

    return Scaffold(
      backgroundColor: kAppBg,
      extendBody: true,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            // Pinned Header Bar
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 10),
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
                          size: 24, color: kAppDeepNavy),
                    ),
                  ),
                  const Expanded(
                    child: Text(
                      'Class Check-In',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 17.5,
                        color: kAppDeepNavy,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  GestureDetector(
                    onTap: () => showAppPopup(
                      context,
                      type: AppPopupType.info,
                      title: 'How Check-In Works',
                      message:
                          'Scan the rotating projector QR code or type the 6-character code, confirm your identity, and complete the liveness camera prompt.',
                    ),
                    child: Container(
                      width: 44,
                      height: 44,
                      decoration: const BoxDecoration(
                        color: kAppCardWhite,
                        shape: BoxShape.circle,
                        boxShadow: kCardShadow,
                      ),
                      child: const Icon(Icons.help_outline_rounded,
                          size: 20, color: kAppDeepNavy),
                    ),
                  ),
                ],
              ),
            ),

            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 118),
                children: [
                  // Native Clean White Session Check-In Card (matching Profile & Courses)
                  Container(
                    padding: const EdgeInsets.all(22),
                    decoration: BoxDecoration(
                      color: kAppCardWhite,
                      borderRadius: BorderRadius.circular(26),
                      boxShadow: kCardShadow,
                    ),
                    child: Column(
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 10, vertical: 5),
                              decoration: BoxDecoration(
                                color: const Color(0xFFEEF2FF),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                widget.enrolledClass.courseCode,
                                style: const TextStyle(
                                  color: kAppRoyalBlue,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            Text(
                              _timeString,
                              style: const TextStyle(
                                color: kAppDeepNavy,
                                fontSize: 16,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 0.4,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 18),

                        // Circular Check-In Action Button
                        GestureDetector(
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
                            width: 150,
                            height: 150,
                            padding: const EdgeInsets.all(10),
                            decoration: const BoxDecoration(
                              shape: BoxShape.circle,
                              color: Color(0xFFEEF2FF),
                            ),
                            child: Container(
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                gradient: const LinearGradient(
                                  begin: Alignment.topLeft,
                                  end: Alignment.bottomRight,
                                  colors: [kAppRoyalBlue, Color(0xFF1D4ED8)],
                                ),
                                boxShadow: [
                                  BoxShadow(
                                    color: kAppRoyalBlue.withValues(alpha: 0.30),
                                    blurRadius: 20,
                                    offset: const Offset(0, 8),
                                  ),
                                ],
                              ),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  if (_isLoading)
                                    const SizedBox(
                                      width: 30,
                                      height: 30,
                                      child: CircularProgressIndicator(
                                          color: Colors.white,
                                          strokeWidth: 2.5),
                                    )
                                  else
                                    Icon(
                                      _codeController.text.trim().isEmpty
                                          ? Icons.qr_code_scanner_rounded
                                          : Icons.touch_app_outlined,
                                      color: Colors.white,
                                      size: 40,
                                    ),
                                  const SizedBox(height: 8),
                                  Text(
                                    _codeController.text.trim().isEmpty
                                        ? 'Scan QR'
                                        : 'Check In',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontWeight: FontWeight.w800,
                                      fontSize: 15,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),

                        const SizedBox(height: 16),
                        Text(
                          widget.enrolledClass.courseTitle,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: kAppDeepNavy,
                            fontSize: 15.5,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'GPS confirms lecture hall geofence during check-in',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            color: kAppTextMuted,
                            fontSize: 11.5,
                          ),
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 14),

                  // Session Details Strip
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 16),
                    decoration: BoxDecoration(
                      color: kAppCardWhite,
                      borderRadius: BorderRadius.circular(20),
                      boxShadow: kCardShadow,
                    ),
                    child: Row(
                      children: [
                        _AttendStatCol(
                            label: 'Room', value: session?.venue ?? '--'),
                        _AttendStatCol(label: 'Closes', value: closesLabel),
                        _AttendStatCol(label: 'Session', value: sessionShort),
                      ],
                    ),
                  ),

                  const SizedBox(height: 16),

                  if (_errorMessage != null) ...[
                    AppErrorState(
                      title: 'Could not join this session',
                      message: _errorMessage!,
                      actionLabel: 'Got it',
                      onAction: () => setState(() => _errorMessage = null),
                    ),
                    const SizedBox(height: 16),
                  ],

                  // Session Code Input Card
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: kAppCardWhite,
                      borderRadius: BorderRadius.circular(22),
                      boxShadow: kCardShadow,
                    ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Expanded(
                        child: Text(
                          'Or Enter Projector Code',
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                            color: kAppDeepNavy,
                          ),
                        ),
                      ),
                      GestureDetector(
                        onTap: _openQrScanner,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 6),
                          decoration: BoxDecoration(
                            color: const Color(0xFFEFF6FF),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.qr_code_scanner,
                                  size: 14, color: kAppRoyalBlue),
                              SizedBox(width: 5),
                              Text(
                                'Scan QR',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                  color: kAppRoyalBlue,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _codeController,
                    textAlign: TextAlign.center,
                    textCapitalization: TextCapitalization.characters,
                    textInputAction: TextInputAction.done,
                    onSubmitted: (_) => _showIdentityConfirmation(),
                    onChanged: (value) {
                      if (value.isNotEmpty && _qrPayload != null) {
                        setState(() => _qrPayload = null);
                      } else {
                        setState(() {});
                      }
                    },
                    style: const TextStyle(
                      fontSize: 20,
                      letterSpacing: 6,
                      fontWeight: FontWeight.w800,
                      color: kAppDeepNavy,
                    ),
                    decoration: InputDecoration(
                      hintText: '6-CHAR CODE',
                      hintStyle: const TextStyle(
                        color: Color(0xFFCBD5E1),
                        letterSpacing: 4,
                        fontSize: 16,
                      ),
                      filled: true,
                      fillColor: const Color(0xFFF4F6FB),
                      contentPadding: const EdgeInsets.symmetric(vertical: 14),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: BorderSide.none,
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: BorderSide.none,
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide:
                            const BorderSide(color: kAppRoyalBlue, width: 1.5),
                      ),
                    ),
                  ),
                  if (_codeController.text.trim().isNotEmpty) ...[
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      height: 48,
                      child: ElevatedButton(
                        onPressed: _isLoading ? null : _showIdentityConfirmation,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: kAppDeepNavy,
                          foregroundColor: Colors.white,
                          elevation: 0,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(24),
                          ),
                        ),
                        child: const Text(
                          'Continue with Code',
                          style: TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),

            const SizedBox(height: 22),

            // Recent Attendance Section
            Row(
              children: [
                const Text(
                  'Recent Check-Ins',
                  style: TextStyle(
                    fontSize: 16.5,
                    fontWeight: FontWeight.w800,
                    color: kAppDeepNavy,
                  ),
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
                      boxShadow: kCardShadow,
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          _recordPeriod,
                          style: const TextStyle(
                            fontSize: 12,
                            color: kAppDeepNavy,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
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

            if (_historyError != null)
              AppErrorState(
                title: 'Recent attendance could not load',
                message: _historyError!,
                actionLabel: 'Try Again',
                onAction: _loadLogs,
              )
            else if (_filteredRecords.isEmpty)
              Container(
                padding: const EdgeInsets.all(22),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  boxShadow: kCardShadow,
                ),
                child: const Center(
                  child: Text(
                    'No attendance records for this period',
                    style: TextStyle(fontSize: 13, color: kAppTextMuted),
                  ),
                ),
              )
            else
              for (final r in _filteredRecords.take(5))
                Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(18),
                    boxShadow: kCardShadow,
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              r.courseCode,
                              style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w800,
                                color: kAppDeepNavy,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              '${_formatDate(r.date)} · ${_formatTime(r.markedAt ?? r.date)}',
                              style: const TextStyle(
                                fontSize: 12,
                                color: kAppTextMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: r.status == 'present'
                              ? const Color(0xFFECFDF5)
                              : r.status == 'late'
                                  ? const Color(0xFFFEF3C7)
                                  : const Color(0xFFF3F4F6),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          r.status == 'present'
                              ? 'Present'
                              : r.status == 'late'
                                  ? 'Late'
                                  : r.status == 'absent'
                                      ? 'Absent'
                                      : r.status == 'excused'
                                          ? 'Excused'
                                          : 'Review',
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: r.status == 'present'
                                ? const Color(0xFF047857)
                                : r.status == 'late'
                                    ? const Color(0xFFB45309)
                                    : kAppTextMuted,
                          ),
                        ),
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
      bottomNavigationBar: FloatingPillNav(
        currentIndex: 2,
        onTap: (i) {
          if (i == 0) {
            Navigator.pop(context);
          } else if (i != 2 && widget.onTabChanged != null) {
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
          Text(
            label,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: kAppTextMuted,
            ),
          ),
          const SizedBox(height: 5),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w800,
              color: kAppDeepNavy,
            ),
          ),
        ],
      ),
    );
  }
}
