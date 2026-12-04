import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/api_service.dart';
import 's1_login_screen.dart';
import 's2_register_screen.dart';

class _OnboardPage {
  final String tag;
  final String title;
  final String body;
  final Widget illustration;
  _OnboardPage({
    required this.tag,
    required this.title,
    required this.body,
    required this.illustration,
  });
}

class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen>
    with SingleTickerProviderStateMixin {
  final PageController _pageController = PageController();
  int _currentPage = 0;
  late final AnimationController _floatController;
  late final List<_OnboardPage> _pages;

  static const Color _primaryBlack = Color(0xFF111827);

  @override
  void initState() {
    super.initState();
    _floatController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 3),
    )..repeat(reverse: true);

    _pages = [
      _OnboardPage(
        tag: 'STEP 01 · DEVICE BINDING',
        title: 'One Student, One Device',
        body:
            'Register with your university index number and email OTP. A private hardware key binds your account strictly to this phone.',
        illustration: _IllustrationCollaboration(animation: _floatController),
      ),
      _OnboardPage(
        tag: 'STEP 02 · BIOMETRIC CHECK-IN',
        title: 'QR Check-In & Face Match',
        body:
            'Scan the active classroom QR and submit a selfie for face matching. Your check-in still needs lecturer review until liveness is verified by the server.',
        illustration: _IllustrationLecturer(animation: _floatController),
      ),
      _OnboardPage(
        tag: 'STEP 03 · TRACK ATTENDANCE',
        title: 'Monitor Every Course',
        body:
            'View your live attendance percentage, review flagged check-ins, and stay safely above the 75% course requirement.',
        illustration: _IllustrationSchedule(animation: _floatController),
      ),
    ];
  }

  @override
  void dispose() {
    _pageController.dispose();
    _floatController.dispose();
    super.dispose();
  }

  void _next() {
    if (_currentPage < _pages.length - 1) {
      _pageController.nextPage(
        duration: const Duration(milliseconds: 380),
        curve: Curves.easeInOutCubic,
      );
    } else {
      _goToLogin();
    }
  }

  void _goToLogin() {
    final api = Provider.of<ApiService>(context, listen: false);
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => S1LoginScreen(api: api)),
    );
  }

  void _goToRegister() {
    final api = Provider.of<ApiService>(context, listen: false);
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => S2RegisterScreen(api: api)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isLast = _currentPage == _pages.length - 1;

    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Column(
          children: [
            // Top bar with subtle skip button
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 12, 20, 0),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Rollcallgo',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                      color: _primaryBlack,
                      letterSpacing: -0.3,
                    ),
                  ),
                  TextButton(
                    onPressed: _goToLogin,
                    child: const Text(
                      'Skip',
                      style: TextStyle(
                        color: Color(0xFF6B7280),
                        fontSize: 13.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),

            Expanded(
              child: PageView.builder(
                controller: _pageController,
                onPageChanged: (i) => setState(() => _currentPage = i),
                itemCount: _pages.length,
                itemBuilder: (ctx, i) => _PageContent(page: _pages[i]),
              ),
            ),

            // Minimalist dot indicator
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 14),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(_pages.length, (i) {
                  final active = i == _currentPage;
                  return AnimatedContainer(
                    duration: const Duration(milliseconds: 250),
                    margin: const EdgeInsets.symmetric(horizontal: 4),
                    width: active ? 22 : 6,
                    height: 5,
                    decoration: BoxDecoration(
                      color: active ? _primaryBlack : const Color(0xFFD1D5DB),
                      borderRadius: BorderRadius.circular(4),
                    ),
                  );
                }),
              ),
            ),

            // Bottom Action Buttons
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 6, 24, 24),
              child: Column(
                children: [
                  SizedBox(
                    width: double.infinity,
                    height: 52,
                    child: ElevatedButton(
                      onPressed: _next,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _primaryBlack,
                        foregroundColor: Colors.white,
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(28),
                        ),
                      ),
                      child: Text(
                        isLast ? 'Sign In to Account' : 'Continue',
                        style: const TextStyle(
                            fontSize: 15.5, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ),
                  if (isLast) ...[
                    const SizedBox(height: 10),
                    SizedBox(
                      width: double.infinity,
                      height: 50,
                      child: OutlinedButton(
                        onPressed: _goToRegister,
                        style: OutlinedButton.styleFrom(
                          foregroundColor: _primaryBlack,
                          side: const BorderSide(color: Color(0xFFE5E7EB)),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(28),
                          ),
                        ),
                        child: const Text(
                          'Create Student Account',
                          style: TextStyle(
                              fontSize: 14.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PageContent extends StatelessWidget {
  final _OnboardPage page;
  const _PageContent({required this.page});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 28),
      child: Column(
        children: [
          const SizedBox(height: 8),
          Expanded(
            flex: 6,
            child: Center(
              child: AspectRatio(
                aspectRatio: 1.05,
                child: page.illustration,
              ),
            ),
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
            decoration: BoxDecoration(
              color: const Color(0xFFF3F4F6),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Text(
              page.tag,
              style: const TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w700,
                color: Color(0xFF4B5563),
                letterSpacing: 0.7,
              ),
            ),
          ),
          const SizedBox(height: 12),
          Text(
            page.title,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 23,
              fontWeight: FontWeight.w800,
              color: Color(0xFF111827),
              letterSpacing: -0.4,
            ),
          ),
          const SizedBox(height: 10),
          Text(
            page.body,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 13.5,
              color: Color(0xFF6B7280),
              height: 1.5,
            ),
          ),
          const Spacer(flex: 1),
        ],
      ),
    );
  }
}

class _IllustrationCollaboration extends StatelessWidget {
  final Animation<double> animation;
  const _IllustrationCollaboration({required this.animation});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: animation,
      builder: (context, _) {
        final dy = math.sin(animation.value * math.pi) * 3.5;
        return Transform.translate(
          offset: Offset(0, dy),
          child: CustomPaint(
            painter: _CollabPainter(),
            size: Size.infinite,
          ),
        );
      },
    );
  }
}

class _CollabPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    const charcoal = Color(0xFF1E293B);
    final stroke = Paint()
      ..color = charcoal
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final fill = Paint()
      ..color = charcoal
      ..style = PaintingStyle.fill;

    final paleFill = Paint()
      ..color = charcoal.withValues(alpha: 0.12)
      ..style = PaintingStyle.fill;

    final w = size.width;
    final h = size.height;

    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.46, h * 0.16, w * 0.44, h * 0.32),
          const Radius.circular(8)),
      stroke,
    );
    canvas.drawArc(
      Rect.fromCircle(center: Offset(w * 0.72, h * 0.28), radius: w * 0.10),
      -math.pi / 2,
      math.pi * 1.2,
      true,
      fill,
    );
    canvas.drawArc(
      Rect.fromCircle(center: Offset(w * 0.72, h * 0.28), radius: w * 0.10),
      -math.pi / 2 + math.pi * 1.2,
      math.pi * 0.8,
      true,
      paleFill,
    );

    canvas.drawCircle(Offset(w * 0.22, h * 0.25), w * 0.08, stroke);
    canvas.drawCircle(Offset(w * 0.22, h * 0.25), w * 0.03, fill);

    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(w * 0.20, h * 0.60, w * 0.60, 6),
          const Radius.circular(3)),
      fill,
    );
    canvas.drawLine(
        Offset(w * 0.26, h * 0.60), Offset(w * 0.26, h * 0.86), stroke);
    canvas.drawLine(
        Offset(w * 0.74, h * 0.60), Offset(w * 0.74, h * 0.86), stroke);

    canvas.drawCircle(Offset(w * 0.50, h * 0.32), 14, stroke);
    final presenterBody = Path()
      ..moveTo(w * 0.42, h * 0.40)
      ..lineTo(w * 0.58, h * 0.40)
      ..lineTo(w * 0.56, h * 0.66)
      ..lineTo(w * 0.44, h * 0.66)
      ..close();
    canvas.drawPath(presenterBody, stroke);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.50, h * 0.46, 16, 22), const Radius.circular(3)),
      fill,
    );

    canvas.drawCircle(Offset(w * 0.22, h * 0.46), 12, stroke);
    canvas.drawLine(
        Offset(w * 0.22, h * 0.52), Offset(w * 0.20, h * 0.68), stroke);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.28, h * 0.54, 22, 14), const Radius.circular(2)),
      stroke,
    );

    canvas.drawCircle(Offset(w * 0.78, h * 0.46), 12, stroke);
    canvas.drawLine(
        Offset(w * 0.78, h * 0.52), Offset(w * 0.80, h * 0.68), stroke);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.62, h * 0.54, 22, 14), const Radius.circular(2)),
      fill,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _IllustrationLecturer extends StatelessWidget {
  final Animation<double> animation;
  const _IllustrationLecturer({required this.animation});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: animation,
      builder: (context, _) {
        final dy = math.sin(animation.value * math.pi) * 3.5;
        return Transform.translate(
          offset: Offset(0, dy),
          child: CustomPaint(
            painter: _LecturerPainter(),
            size: Size.infinite,
          ),
        );
      },
    );
  }
}

class _LecturerPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    const charcoal = Color(0xFF1E293B);
    final stroke = Paint()
      ..color = charcoal
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final fill = Paint()
      ..color = charcoal
      ..style = PaintingStyle.fill;

    final w = size.width;
    final h = size.height;

    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.22, h * 0.22, w * 0.64, h * 0.52),
          const Radius.circular(16)),
      stroke,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(w * 0.44, h * 0.74, w * 0.20, 8),
          const Radius.circular(4)),
      fill,
    );

    canvas.drawCircle(Offset(w * 0.74, h * 0.16), 11, stroke);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.72, h * 0.19, 6, 4), const Radius.circular(1)),
      fill,
    );

    final hair = Path()
      ..moveTo(w * 0.44, h * 0.32)
      ..cubicTo(w * 0.40, h * 0.20, w * 0.58, h * 0.20, w * 0.54, h * 0.32)
      ..lineTo(w * 0.58, h * 0.52)
      ..lineTo(w * 0.42, h * 0.52)
      ..close();
    canvas.drawPath(hair, stroke);
    canvas.drawCircle(Offset(w * 0.49, h * 0.35), 13, stroke);
    canvas.drawLine(
        Offset(w * 0.55, h * 0.42), Offset(w * 0.72, h * 0.34), stroke);
    canvas.drawCircle(Offset(w * 0.73, h * 0.33), 4, fill);

    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.70, h * 0.50, 10, 36), const Radius.circular(2)),
      fill,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.74, h * 0.48, 10, 38), const Radius.circular(2)),
      stroke,
    );

    canvas.drawOval(
        Rect.fromLTWH(w * 0.12, h * 0.58, w * 0.28, h * 0.26), stroke);
    canvas.drawCircle(Offset(w * 0.22, h * 0.54), 10, stroke);
    canvas.drawLine(
        Offset(w * 0.22, h * 0.60), Offset(w * 0.28, h * 0.72), stroke);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.24, h * 0.64, 16, 10), const Radius.circular(2)),
      fill,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _IllustrationSchedule extends StatelessWidget {
  final Animation<double> animation;
  const _IllustrationSchedule({required this.animation});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: animation,
      builder: (context, _) {
        final dy = math.sin(animation.value * math.pi) * 3.5;
        return Transform.translate(
          offset: Offset(0, dy),
          child: CustomPaint(
            painter: _SchedulePainter(),
            size: Size.infinite,
          ),
        );
      },
    );
  }
}

class _SchedulePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    const charcoal = Color(0xFF1E293B);
    final stroke = Paint()
      ..color = charcoal
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final fill = Paint()
      ..color = charcoal
      ..style = PaintingStyle.fill;

    final paleFill = Paint()
      ..color = charcoal.withValues(alpha: 0.14)
      ..style = PaintingStyle.fill;

    final w = size.width;
    final h = size.height;

    canvas.drawCircle(Offset(w * 0.26, h * 0.24), 26, stroke);
    canvas.drawArc(
      Rect.fromCircle(center: Offset(w * 0.26, h * 0.24), radius: 26),
      -math.pi / 2,
      math.pi * 0.75,
      true,
      paleFill,
    );
    canvas.drawLine(
        Offset(w * 0.26, h * 0.24), Offset(w * 0.26, h * 0.12), stroke);
    canvas.drawLine(
        Offset(w * 0.26, h * 0.24), Offset(w * 0.36, h * 0.24), stroke);

    final board = RRect.fromRectAndRadius(
      Rect.fromLTWH(w * 0.34, h * 0.22, w * 0.54, h * 0.52),
      const Radius.circular(14),
    );
    canvas.drawRRect(board, stroke);

    canvas.drawLine(
        Offset(w * 0.52, h * 0.22), Offset(w * 0.52, h * 0.74), stroke);
    canvas.drawLine(
        Offset(w * 0.70, h * 0.22), Offset(w * 0.70, h * 0.74), stroke);

    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.38, h * 0.32, 28, 20), const Radius.circular(4)),
      fill,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.56, h * 0.44, 28, 20), const Radius.circular(4)),
      paleFill,
    );

    canvas.drawCircle(Offset(w * 0.28, h * 0.64), 11, stroke);
    canvas.drawLine(
        Offset(w * 0.28, h * 0.70), Offset(w * 0.28, h * 0.82), stroke);
    canvas.drawArc(
      Rect.fromLTWH(w * 0.16, h * 0.78, w * 0.24, 18),
      0,
      math.pi,
      false,
      stroke,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.24, h * 0.70, 18, 12), const Radius.circular(2)),
      fill,
    );

    canvas.drawCircle(Offset(w * 0.86, h * 0.42), 11, stroke);
    canvas.drawLine(
        Offset(w * 0.86, h * 0.48), Offset(w * 0.84, h * 0.74), stroke);
    canvas.drawLine(
        Offset(w * 0.84, h * 0.54), Offset(w * 0.74, h * 0.40), stroke);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
