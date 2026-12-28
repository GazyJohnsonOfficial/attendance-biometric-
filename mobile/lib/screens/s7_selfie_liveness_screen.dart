import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:camera/camera.dart';
import 'package:crypto/crypto.dart';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../services/liveness_verifier.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import '../widgets/rollcall_page_loader.dart';
import 's8_result_screen.dart';

class S7SelfieLivenessScreen extends StatefulWidget {
  final ApiService api;
  final CheckinChallenge challenge;
  final String studentIndex;
  final EnrolledClass enrolledClass;
  final String enteredCode;

  const S7SelfieLivenessScreen({
    super.key,
    required this.api,
    required this.challenge,
    required this.studentIndex,
    required this.enrolledClass,
    required this.enteredCode,
  });

  @override
  State<S7SelfieLivenessScreen> createState() => _S7SelfieLivenessScreenState();
}

class _S7SelfieLivenessScreenState extends State<S7SelfieLivenessScreen>
    with TickerProviderStateMixin {
  int _secondsLeft = 60;
  Timer? _timer;
  bool _isSubmitting = false;
  bool _clientLivenessCompleted = false;
  final List<Uint8List> _capturedFrames = [];
  CameraController? _cameraController;
  String? _cameraError;
  String? _captureMessage;

  late final AnimationController _scanController;
  late final Animation<double> _scanAnim;

  @override
  void initState() {
    super.initState();
    _captureMessage = _captureInstruction;
    _startCountdown();
    _initializeCamera();

    _scanController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat(reverse: true);

    _scanAnim = Tween<double>(begin: 0.0, end: 1.0).animate(
      CurvedAnimation(parent: _scanController, curve: Curves.easeInOut),
    );
  }

  void _startCountdown() {
    _secondsLeft = widget.challenge.expiresInSeconds > 0
        ? math.min(widget.challenge.expiresInSeconds, 180)
        : 180;
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return;
      if (_secondsLeft > 1) {
        setState(() => _secondsLeft--);
      } else {
        t.cancel();
        setState(() {
          _secondsLeft = 0;
          _captureMessage =
              'The challenge expired. Return to the class and scan the session code again.';
        });
      }
    });
  }

  Future<void> _initializeCamera() async {
    try {
      final cameras = await availableCameras();
      if (cameras.isEmpty) {
        throw Exception('No camera is available on this device.');
      }
      final camera = cameras.firstWhere(
        (camera) => camera.lensDirection == CameraLensDirection.front,
        orElse: () => cameras.first,
      );
      final controller = CameraController(
        camera,
        ResolutionPreset.high,
        enableAudio: false,
      );
      await controller.initialize();
      if (!mounted) {
        await controller.dispose();
        return;
      }
      setState(() {
        _cameraController = controller;
        _cameraError = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _cameraError = e.toString().replaceAll('Exception: ', '');
      });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _scanController.dispose();
    final controller = _cameraController;
    if (controller != null) unawaited(controller.dispose());
    super.dispose();
  }

  String get _promptText {
    switch (widget.challenge.livenessPrompt) {
      case 'turn_head':
        return 'Turn your head to either side';
      case 'blink_twice':
        return 'Blink, then capture with eyes closed';
      case 'turn_head_left':
        return 'Turn your head slightly left';
      case 'turn_head_right':
        return 'Turn your head slightly right';
      case 'smile':
        return 'Smile naturally';
      case 'tilt_up':
        return 'Tilt your head up slightly';
      case 'tilt_down':
        return 'Tilt your head down slightly';
      default:
        return 'Look directly at camera';
    }
  }

  String get _captureInstruction {
    switch (_capturedFrames.length) {
      case 0:
        return 'Look straight ahead and capture the first frame.';
      case 1:
        return '$_promptText, then capture the second frame.';
      default:
        return 'Return to center and capture the final frame.';
    }
  }

  String get _captureButtonLabel {
    switch (_capturedFrames.length) {
      case 0:
        return 'Capture neutral frame';
      case 1:
        return 'Capture movement frame';
      case 2:
        return 'Capture return frame';
      default:
        return 'Submit frames';
    }
  }

  Future<Position> _getCurrentPosition() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      throw Exception('Turn on location services before checking in.');
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) {
        throw Exception(
            'Allow location access to verify your classroom check-in.');
      }
    }
    if (permission == LocationPermission.deniedForever) {
      throw Exception(
          'Location access is blocked. Enable it in your device settings.');
    }

    return Geolocator.getCurrentPosition(
      desiredAccuracy: LocationAccuracy.best,
      timeLimit: const Duration(seconds: 10),
    );
  }

  Future<void> _captureAndSubmit() async {
    if (_isSubmitting) return;
    if (_capturedFrames.length == 3) {
      await _submitCapturedFrames();
      return;
    }
    final controller = _cameraController;
    if (controller == null || !controller.value.isInitialized) {
      setState(() => _captureMessage =
          _cameraError ?? 'Waiting for camera access. Please try again.');
      return;
    }

    setState(() => _isSubmitting = true);
    try {
      final photo = await controller.takePicture();
      final imageBytes = await photo.readAsBytes();
      if (_capturedFrames.length == 1) {
        final validation =
            await verifyLivenessPhoto(photo, widget.challenge.livenessPrompt);
        if (validation.supported && !validation.passed) {
          setState(() {
            _isSubmitting = false;
            _captureMessage = validation.message;
          });
          return;
        }
        _clientLivenessCompleted = validation.passed;
      }

      _capturedFrames.add(imageBytes);
      if (_capturedFrames.length < 3) {
        setState(() {
          _isSubmitting = false;
          _captureMessage = _captureInstruction;
        });
        return;
      }

      await _submitCapturedFrames();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _captureMessage =
            'Could not capture or check the selfie: ${e.toString().replaceAll('Exception: ', '')}';
      });
    }
  }

  Future<void> _submitCapturedFrames() async {
    final combinedBytes = BytesBuilder(copy: false);
    for (final frame in _capturedFrames) {
      combinedBytes.add(frame);
    }
    final photoKey =
        'selfie_sequence_${sha256.convert(combinedBytes.takeBytes())}';
    await _submitVerification(
      livenessCompleted: _clientLivenessCompleted,
      photoKey: photoKey,
      photoFramesBase64: _capturedFrames.map(base64Encode).toList(),
    );
  }

  Future<void> _submitVerification({
    required bool livenessCompleted,
    required String photoKey,
    required List<String> photoFramesBase64,
  }) async {
    late final Position pos;
    try {
      pos = await _getCurrentPosition();
    } catch (e) {
      if (!mounted) return;
      setState(() => _isSubmitting = false);
      final rawMsg = e.toString().replaceAll('Exception: ', '');
      final friendly = rawMsg.contains('TimeoutException')
          ? 'Could not get a GPS fix in time. Step near a window or enable high-accuracy location and try again.'
          : rawMsg;
      showAppErrorDialog(
        context,
        title: 'Location & Geofence Required',
        message: friendly,
        actionLabel: 'Try Again',
        onAction: _captureAndSubmit,
      );
      return;
    }

    final lat = pos.latitude;
    final lng = pos.longitude;
    final acc = pos.accuracy;
    final isMock = pos.isMocked;

    try {
      final result = await widget.api.submitCheckin(
        challengeId: widget.challenge.challengeId,
        nonce: widget.challenge.nonce,
        latitude: lat,
        longitude: lng,
        accuracyM: acc,
        mockLocation: isMock,
        livenessCompleted: livenessCompleted,
        photoKey: photoKey,
        photoFramesBase64: photoFramesBase64,
      );

      if (!mounted) return;
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(
          builder: (_) => S8ResultScreen(
            result: result,
            courseCode: widget.challenge.courseCode,
            studentIndex: widget.studentIndex,
            api: widget.api,
          ),
        ),
      );
    } on ApiNetworkException catch (e) {
      if (!mounted) return;
      setState(() => _isSubmitting = false);
      showAppErrorDialog(
        context,
        title: 'Connection Lost — Ready to Retry',
        message:
            '${e.message} Attendance was not sent while offline. Your captured verification frames are still ready—reconnect and tap Retry Submit.',
        actionLabel: 'Retry Submit',
        onAction: _submitCapturedFrames,
        secondaryLabel: 'Return to Check-In',
        onSecondary: () => Navigator.of(context).pop(),
      );
    } on ApiActionException catch (e) {
      if (!mounted) return;
      setState(() => _isSubmitting = false);
      final isFaceRetry = e.code == 'FACE_MISMATCH' ||
          e.code == 'FACE_CAPTURE_INVALID' ||
          e.code == 'LIVENESS_MOVEMENT_REQUIRED' ||
          e.code == 'SPOOF_DETECTED';
      if (isFaceRetry) {
        _capturedFrames.clear();
        _captureMessage = _captureInstruction;
      }
      final title = switch (e.code) {
        'FACE_MISMATCH' => 'Face Verification Failed',
        'FACE_CAPTURE_INVALID' ||
        'LIVENESS_MOVEMENT_REQUIRED' =>
          'Adjust Face Scan',
        'SPOOF_DETECTED' => 'Live Face Required',
        'FACE_NOT_ENROLLED' => 'Face Enrollment Required',
        'GEOFENCE_OUTSIDE' => 'Outside Classroom Geofence',
        'MOCK_LOCATION_REJECTED' => 'Mock Location Blocked',
        'LOCATION_REQUIRED' => 'Location Permission Required',
        'SESSION_CLOSED' || 'SEMESTER_CLOSED' => 'Attendance Closed',
        'CHALLENGE_EXPIRED' => 'Challenge Expired',
        _ => 'Check-In Blocked',
      };
      showAppErrorDialog(
        context,
        title: title,
        message: e.message,
        actionLabel: e.retryable ? 'Try Again' : 'Return to Class',
        onAction: e.retryable
            ? (isFaceRetry ? () {} : _submitCapturedFrames)
            : () => Navigator.of(context).pop(),
        secondaryLabel:
            e.code == 'FACE_MISMATCH' ? 'Request Portrait Update' : null,
        onSecondary:
            e.code == 'FACE_MISMATCH' ? _requestPortraitRecapture : null,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _isSubmitting = false);
      showAppErrorDialog(
        context,
        title: 'Check-In Could Not Complete',
        message: e.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _captureAndSubmit,
      );
    }
  }

  Future<void> _requestPortraitRecapture() async {
    try {
      final res = await widget.api.requestPhotoRecapture();
      if (!mounted) return;
      showAppToast(
        context,
        type: AppPopupType.success,
        title: 'Portrait Update Requested',
        message: (res['message'] as String?) ??
            'Your portrait re-capture request has been sent for review.',
      );
    } catch (e) {
      if (!mounted) return;
      showAppToast(
        context,
        type: AppPopupType.error,
        title: 'Request Could Not Send',
        message: e.toString().replaceAll('Exception: ', ''),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.of(context).size;
    final cameraController = _cameraController;
    final cameraReady = cameraController?.value.isInitialized == true;

    return Scaffold(
      backgroundColor: const Color(0xFF18181B), // sleek dark graphite
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Live front-camera preview. Unsupported browser liveness checks are
          // explicitly sent to lecturer review by the verifier fallback.
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Color(0xFF27272A),
                  Color(0xFF18181B),
                  Color(0xFF09090B)
                ],
              ),
            ),
            child: cameraReady
                ? LayoutBuilder(
                    builder: (context, constraints) {
                      final size = cameraController!.value.previewSize;
                      final aspectRatio = size!.height / size.width;
                      return Center(
                        child: AspectRatio(
                          aspectRatio: aspectRatio,
                          child: CameraPreview(cameraController),
                        ),
                      );
                    },
                  )
                : const RollcallCameraPlaceholder(
                    label: 'Preparing front camera...',
                  ),
          ),

          // ── Animated Scan Curtain Effect (Exact Match Image 3) ────────
          AnimatedBuilder(
            animation: _scanAnim,
            builder: (_, __) {
              final top =
                  size.height * 0.16 + _scanAnim.value * (size.height * 0.52);
              return Positioned(
                top: top,
                left: size.width * 0.05,
                right: size.width * 0.05,
                child: Column(
                  children: [
                    Container(
                      height: 1.5,
                      color: Colors.white.withValues(alpha: 0.9),
                    ),
                    Container(
                      height: 110,
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [
                            Colors.white.withValues(alpha: 0.22),
                            Colors.transparent,
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),

          // ── Thin White Rounded Corner Brackets (Exact Match Image 3) ──
          Positioned(
            top: size.height * 0.15,
            left: size.width * 0.06,
            right: size.width * 0.06,
            bottom: size.height * 0.14,
            child: const CustomPaint(
              painter: _Image3CornerBracketPainter(color: Colors.white),
            ),
          ),

          // ── Top Bar Controls: Solid White Circles (Exact Match Image 3)
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: () => Navigator.pop(context),
                    child: Container(
                      width: 44,
                      height: 44,
                      decoration: const BoxDecoration(
                        color: Colors.white,
                        shape: BoxShape.circle,
                        boxShadow: kCardShadow,
                      ),
                      child: const Icon(Icons.chevron_left_rounded,
                          color: kAppTextDark, size: 26),
                    ),
                  ),
                  const Spacer(),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.65),
                      borderRadius: BorderRadius.circular(24),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.face_retouching_natural,
                            color: Colors.white, size: 15),
                        const SizedBox(width: 6),
                        Text(
                          '${_capturedFrames.length + 1}/3 · 0:${_secondsLeft.toString().padLeft(2, '0')}',
                          style: const TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w600),
                        ),
                      ],
                    ),
                  ),
                  const Spacer(),
                  const SizedBox(width: 44),
                ],
              ),
            ),
          ),

          if (_cameraError != null)
            Positioned.fill(
              child: ColoredBox(
                color: Colors.black.withValues(alpha: 0.72),
                child: Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(24),
                    child: AppErrorState(
                      title: 'Camera unavailable',
                      message: _cameraError!,
                      actionLabel: 'Try Again',
                      onAction: _initializeCamera,
                    ),
                  ),
                ),
              ),
            )
          else if (_captureMessage != null)
            Positioned(
              left: 28,
              right: 28,
              top: 98,
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.72),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  _captureMessage!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white, fontSize: 12),
                ),
              ),
            ),

          // ── Bottom Single Green Circular Button (Exact Match Image 3) ─
          Positioned(
            bottom: MediaQuery.of(context).padding.bottom + 24,
            left: 0,
            right: 0,
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  GestureDetector(
                    onTap: _isSubmitting || !cameraReady || _secondsLeft == 0
                        ? null
                        : _captureAndSubmit,
                    child: Container(
                      width: 68,
                      height: 68,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: kAppBlack,
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.45),
                            blurRadius: 22,
                            offset: const Offset(0, 6),
                          ),
                        ],
                      ),
                      child: _isSubmitting
                          ? const Center(
                              child: SizedBox(
                                width: 26,
                                height: 26,
                                child: CircularProgressIndicator(
                                    color: Colors.white, strokeWidth: 2.5),
                              ),
                            )
                          : const Icon(Icons.crop_free_rounded,
                              color: Colors.white, size: 30),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _captureButtonLabel,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ── Exact Match Corner Brackets from Image 3 ─────────────────────────────────
class _Image3CornerBracketPainter extends CustomPainter {
  final Color color;
  const _Image3CornerBracketPainter({required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 2.2
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;

    const r = 26.0;
    const len = 44.0;

    // Top-left
    final tl = Path()
      ..moveTo(0, len)
      ..lineTo(0, r)
      ..arcToPoint(const Offset(r, 0), radius: const Radius.circular(r))
      ..lineTo(len, 0);
    canvas.drawPath(tl, paint);

    // Top-right
    final tr = Path()
      ..moveTo(size.width - len, 0)
      ..lineTo(size.width - r, 0)
      ..arcToPoint(Offset(size.width, r), radius: const Radius.circular(r))
      ..lineTo(size.width, len);
    canvas.drawPath(tr, paint);

    // Bottom-left
    final bl = Path()
      ..moveTo(0, size.height - len)
      ..lineTo(0, size.height - r)
      ..arcToPoint(Offset(r, size.height),
          radius: const Radius.circular(r), clockwise: false)
      ..lineTo(len, size.height);
    canvas.drawPath(bl, paint);

    // Bottom-right
    final br = Path()
      ..moveTo(size.width - len, size.height)
      ..lineTo(size.width - r, size.height)
      ..arcToPoint(Offset(size.width, size.height - r),
          radius: const Radius.circular(r), clockwise: false)
      ..lineTo(size.width, size.height - len);
    canvas.drawPath(br, paint);
  }

  @override
  bool shouldRepaint(_Image3CornerBracketPainter old) => old.color != color;
}
