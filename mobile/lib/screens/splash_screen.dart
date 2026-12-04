import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/api_service.dart';
import 'department_setup_screen.dart';
import 'phone_setup_screen.dart';
import 's3_face_capture_screen.dart';
import 's4_my_classes_screen.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with TickerProviderStateMixin {
  late final AnimationController _enterController;
  late final AnimationController _pulseController;
  late final Animation<double> _fadeIn;
  late final Animation<double> _heroSlide;
  late final Animation<double> _bottomSlide;
  String? _restoreError;

  @override
  void initState() {
    super.initState();
    _enterController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 950),
    );

    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 4),
    )..repeat(reverse: true);

    _fadeIn = CurvedAnimation(parent: _enterController, curve: Curves.easeOut);

    _heroSlide = Tween<double>(begin: 24, end: 0).animate(
      CurvedAnimation(
        parent: _enterController,
        curve: const Interval(0.0, 0.75, curve: Curves.easeOutCubic),
      ),
    );

    _bottomSlide = Tween<double>(begin: 36, end: 0).animate(
      CurvedAnimation(
        parent: _enterController,
        curve: const Interval(0.3, 1.0, curve: Curves.easeOutCubic),
      ),
    );

    _enterController.forward();
    _restoreAccount();
  }

  Future<void> _restoreAccount() async {
    try {
      final api = Provider.of<ApiService>(context, listen: false);
      final user = await api.restoreSession();
      if (!mounted || user == null) return;

      final Widget nextScreen;
      if (!user.departmentActive) {
        nextScreen = DepartmentSetupScreen(api: api, user: user);
      } else if (user.phone?.trim().isNotEmpty != true) {
        nextScreen = PhoneSetupScreen(api: api, user: user);
      } else if (!user.faceEnrolled && user.biometricConsentActive) {
        nextScreen = S3FaceCaptureScreen(api: api, user: user);
      } else {
        nextScreen = S4MyClassesScreen(
          api: api,
          studentIndex: user.indexNumber,
          user: user,
        );
      }

      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => nextScreen),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _restoreError =
            'Your saved sign-in could not be restored. Sign in again to continue.';
      });
      debugPrint('Student session restore failed: $error');
    }
  }

  @override
  void dispose() {
    _enterController.dispose();
    _pulseController.dispose();
    super.dispose();
  }

  void _startOnboarding() {
    Navigator.of(context).pushReplacementNamed('/onboarding');
  }

  void _goToSignIn() {
    Navigator.of(context).pushReplacementNamed('/login');
  }

  @override
  Widget build(BuildContext context) {
    const obsidianBg = Color(0xFF0B1120);
    const slateSurface = Color(0xFF131C31);
    const slateBorder = Color(0xFF243047);

    return Scaffold(
      backgroundColor: obsidianBg,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Subtle animated biometric grid & scan-ring backdrop
          CustomPaint(
            painter: _BiometricBackdropPainter(animation: _pulseController),
          ),

          SafeArea(
            child: LayoutBuilder(
              builder: (context, constraints) {
                return SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(24, 14, 24, 18),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      minHeight: (constraints.maxHeight - 32)
                          .clamp(0.0, double.infinity),
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Top institutional status pill
                        FadeTransition(
                          opacity: _fadeIn,
                          child: Center(
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 14, vertical: 7),
                              decoration: BoxDecoration(
                                color: slateSurface.withValues(alpha: 0.9),
                                borderRadius: BorderRadius.circular(24),
                                border: Border.all(color: slateBorder),
                              ),
                              child: const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.shield_outlined,
                                      color: Color(0xFFCBD5E1), size: 14),
                                  SizedBox(width: 7),
                                  Text(
                                    'UNIVERSITY BIOMETRIC ATTENDANCE',
                                    style: TextStyle(
                                      color: Color(0xFFCBD5E1),
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w700,
                                      letterSpacing: 1.0,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),

                        const SizedBox(height: 18),

                        // Center Hero: Custom Biometric Scan Emblem + Title + Value Prop
                        AnimatedBuilder(
                          animation: _enterController,
                          builder: (context, child) {
                            return FadeTransition(
                              opacity: _fadeIn,
                              child: Transform.translate(
                                offset: Offset(0, _heroSlide.value),
                                child: child,
                              ),
                            );
                          },
                          child: Column(
                            children: [
                              AnimatedBuilder(
                                animation: _pulseController,
                                builder: (context, _) {
                                  final floatY = math.sin(
                                          _pulseController.value * math.pi) *
                                      3;
                                  return Transform.translate(
                                    offset: Offset(0, floatY),
                                    child: SizedBox(
                                      width: 96,
                                      height: 96,
                                      child: CustomPaint(
                                        painter: _BiometricEmblemPainter(
                                          pulse: _pulseController.value,
                                        ),
                                      ),
                                    ),
                                  );
                                },
                              ),
                              const SizedBox(height: 16),
                              const Text(
                                'Rollcallgo',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 36,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: -0.9,
                                ),
                              ),
                              const SizedBox(height: 8),
                              const Padding(
                                padding: EdgeInsets.symmetric(horizontal: 12),
                                child: Text(
                                  'Verified classroom check-in bound directly to your student index number and phone.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    color: Color(0xFF94A3B8),
                                    fontSize: 13.5,
                                    height: 1.45,
                                  ),
                                ),
                              ),
                              if (_restoreError != null) ...[
                                const SizedBox(height: 12),
                                Text(
                                  _restoreError!,
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(
                                    color: Color(0xFFFCA5A5),
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),

                        const SizedBox(height: 18),

                        // 3 Core System Guarantees + CTA Dock
                        AnimatedBuilder(
                          animation: _enterController,
                          builder: (context, child) {
                            return FadeTransition(
                              opacity: _fadeIn,
                              child: Transform.translate(
                                offset: Offset(0, _bottomSlide.value),
                                child: child,
                              ),
                            );
                          },
                          child: Column(
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 14, vertical: 12),
                                decoration: BoxDecoration(
                                  color: slateSurface.withValues(alpha: 0.85),
                                  borderRadius: BorderRadius.circular(20),
                                  border: Border.all(color: slateBorder),
                                ),
                                child: const Column(
                                  children: [
                                    _GuaranteeRow(
                                      icon: Icons.phonelink_lock_rounded,
                                      title: 'Registered Device',
                                      detail:
                                          'A phone is linked to your verified student account',
                                    ),
                                    Divider(
                                        height: 14, color: Color(0xFF1E293B)),
                                    _GuaranteeRow(
                                      icon: Icons.face_retouching_natural,
                                      title: 'Face Match & Lecturer Review',
                                      detail:
                                          'Server matching is active; liveness still needs review',
                                    ),
                                    Divider(
                                        height: 14, color: Color(0xFF1E293B)),
                                    _GuaranteeRow(
                                      icon: Icons.qr_code_scanner_rounded,
                                      title: 'Rotating Projector Codes',
                                      detail:
                                          'Use a signed student-app QR or session code',
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 16),

                              // Primary Pill CTA ("Get started")
                              GestureDetector(
                                onTap: _startOnboarding,
                                child: Container(
                                  height: 58,
                                  padding:
                                      const EdgeInsets.fromLTRB(24, 6, 7, 6),
                                  decoration: BoxDecoration(
                                    color: Colors.white,
                                    borderRadius: BorderRadius.circular(32),
                                    boxShadow: [
                                      BoxShadow(
                                        color: Colors.black
                                            .withValues(alpha: 0.35),
                                        blurRadius: 24,
                                        offset: const Offset(0, 10),
                                      ),
                                    ],
                                  ),
                                  child: Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      const Text(
                                        'Get started',
                                        style: TextStyle(
                                          color: obsidianBg,
                                          fontSize: 16,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                      Container(
                                        width: 44,
                                        height: 44,
                                        decoration: const BoxDecoration(
                                          color: obsidianBg,
                                          shape: BoxShape.circle,
                                        ),
                                        child: const Icon(
                                          Icons.arrow_forward_rounded,
                                          color: Colors.white,
                                          size: 21,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                              const SizedBox(height: 12),

                              // Direct Sign-In Shortcut for returning students
                              GestureDetector(
                                onTap: _goToSignIn,
                                behavior: HitTestBehavior.opaque,
                                child: const Padding(
                                  padding: EdgeInsets.symmetric(vertical: 4),
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      Text(
                                        'Already registered? ',
                                        style: TextStyle(
                                          color: Color(0xFF94A3B8),
                                          fontSize: 13.5,
                                        ),
                                      ),
                                      Text(
                                        'Sign in',
                                        style: TextStyle(
                                          color: Colors.white,
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _GuaranteeRow extends StatelessWidget {
  final IconData icon;
  final String title;
  final String detail;

  const _GuaranteeRow({
    required this.icon,
    required this.title,
    required this.detail,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 34,
          height: 34,
          decoration: BoxDecoration(
            color: const Color(0xFF1E293B),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, color: Colors.white, size: 17),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 1),
              Text(
                detail,
                style: const TextStyle(
                  color: Color(0xFF94A3B8),
                  fontSize: 11.5,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _BiometricEmblemPainter extends CustomPainter {
  final double pulse;
  _BiometricEmblemPainter({required this.pulse});

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);

    // Outer ambient ring
    final outerRing = Paint()
      ..color = Colors.white.withValues(alpha: 0.08 + pulse * 0.06)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    canvas.drawCircle(center, size.width * 0.48, outerRing);

    // Inner glass disc
    final discPaint = Paint()
      ..color = const Color(0xFF1E293B)
      ..style = PaintingStyle.fill;
    canvas.drawCircle(center, size.width * 0.39, discPaint);

    final discBorder = Paint()
      ..color = Colors.white.withValues(alpha: 0.22)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4;
    canvas.drawCircle(center, size.width * 0.39, discBorder);

    // 4 Corner scan reticle brackets
    final reticlePaint = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.6
      ..strokeCap = StrokeCap.round;

    final b = size.width * 0.21;
    final len = size.width * 0.09;
    final left = center.dx - b;
    final right = center.dx + b;
    final top = center.dy - b;
    final bottom = center.dy + b;

    // Top-left
    canvas.drawPath(
      Path()
        ..moveTo(left, top + len)
        ..lineTo(left, top)
        ..lineTo(left + len, top),
      reticlePaint,
    );
    // Top-right
    canvas.drawPath(
      Path()
        ..moveTo(right - len, top)
        ..lineTo(right, top)
        ..lineTo(right, top + len),
      reticlePaint,
    );
    // Bottom-left
    canvas.drawPath(
      Path()
        ..moveTo(left, bottom - len)
        ..lineTo(left, bottom)
        ..lineTo(left + len, bottom),
      reticlePaint,
    );
    // Bottom-right
    canvas.drawPath(
      Path()
        ..moveTo(right - len, bottom)
        ..lineTo(right, bottom)
        ..lineTo(right, bottom - len),
      reticlePaint,
    );

    // Minimalist biometric face contour inside brackets
    final faceStroke = Paint()
      ..color = const Color(0xFFE2E8F0)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round;

    // Eyes
    final eyePaint = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.fill;
    canvas.drawCircle(Offset(center.dx - 7, center.dy - 4), 2.0, eyePaint);
    canvas.drawCircle(Offset(center.dx + 7, center.dy - 4), 2.0, eyePaint);

    // Nose vertical guide
    canvas.drawLine(
      Offset(center.dx, center.dy - 4),
      Offset(center.dx, center.dy + 3),
      faceStroke,
    );

    // Smile / verified arc
    canvas.drawArc(
      Rect.fromCenter(
          center: Offset(center.dx, center.dy + 5), width: 16, height: 10),
      0.15 * math.pi,
      0.7 * math.pi,
      false,
      faceStroke,
    );

    // Subtle moving horizontal scan beam
    final scanY = top + 6 + (bottom - top - 12) * pulse;
    final scanPaint = Paint()
      ..color = Colors.white.withValues(alpha: 0.45)
      ..strokeWidth = 1.6;
    canvas.drawLine(
        Offset(left + 4, scanY), Offset(right - 4, scanY), scanPaint);
  }

  @override
  bool shouldRepaint(_BiometricEmblemPainter oldDelegate) =>
      oldDelegate.pulse != pulse;
}

class _BiometricBackdropPainter extends CustomPainter {
  final Animation<double> animation;
  _BiometricBackdropPainter({required this.animation})
      : super(repaint: animation);

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width * 0.5, size.height * 0.34);
    final t = animation.value;

    // Subtle radial spotlight behind emblem
    final glowPaint = Paint()
      ..shader = RadialGradient(
        colors: [
          const Color(0xFF1E293B).withValues(alpha: 0.55),
          const Color(0xFF0B1120).withValues(alpha: 0.0),
        ],
      ).createShader(
          Rect.fromCircle(center: center, radius: size.width * 0.72));
    canvas.drawCircle(center, size.width * 0.72, glowPaint);

    // Subtle concentric biometric rings
    final ringPaint = Paint()
      ..color = const Color(0xFF1E293B).withValues(alpha: 0.55)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.0;

    for (final factor in [0.28, 0.46, 0.66]) {
      canvas.drawCircle(center, size.width * factor + t * 4, ringPaint);
    }
  }

  @override
  bool shouldRepaint(_BiometricBackdropPainter oldDelegate) => true;
}
