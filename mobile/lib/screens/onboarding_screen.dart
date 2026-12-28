import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/api_service.dart';
import 's1_login_screen.dart';

class _OnboardSlide {
  final String title;
  final String body;
  final String imageAsset;
  final IconData chipIcon;
  final String chipLabel;

  const _OnboardSlide({
    required this.title,
    required this.body,
    required this.imageAsset,
    required this.chipIcon,
    required this.chipLabel,
  });
}

class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen>
    with TickerProviderStateMixin {
  final PageController _pageController = PageController();
  double _pageOffset = 0.0;
  int _currentPage = 0;

  late final AnimationController _enterController;
  late final AnimationController _kenBurnsController;
  late final Animation<double> _enterFade;

  static const Color _deepNavy = Color(0xFF081140);
  static const Color _royalBlue = Color(0xFF2563EB);
  static const Color _rollcallOrange = Color(0xFFF59E0B);

  static const List<_OnboardSlide> _slides = [
    _OnboardSlide(
      title: 'Scan & check in\nin seconds',
      body:
          'Point your camera at the classroom projector code and confirm your attendance without paper sign-in sheets.',
      imageAsset: 'assets/images/onboard_user_1.png',
      chipIcon: Icons.qr_code_scanner_rounded,
      chipLabel: 'Classroom QR Check-In',
    ),
    _OnboardSlide(
      title: 'One student,\none bound phone',
      body:
          'Your account binds to your phone’s private hardware key, protecting your student index number from unauthorized access.',
      imageAsset: 'assets/images/onboard_user_2.png',
      chipIcon: Icons.phonelink_lock_rounded,
      chipLabel: 'Hardware-Bound Security',
    ),
    _OnboardSlide(
      title: 'Verify in class &\ntrack your rate',
      body:
          'Complete a quick facial check-in during class and monitor your attendance percentage across every course.',
      imageAsset: 'assets/images/onboard_user_3.png',
      chipIcon: Icons.face_retouching_natural,
      chipLabel: 'Face Verification & Stats',
    ),
  ];

  @override
  void initState() {
    super.initState();
    _enterController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 450),
    )..forward();
    _enterFade = CurvedAnimation(parent: _enterController, curve: Curves.easeOut);

    _kenBurnsController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 7),
    )..repeat(reverse: true);

    _pageController.addListener(() {
      if (_pageController.hasClients) {
        setState(() {
          _pageOffset = _pageController.page ?? _currentPage.toDouble();
        });
      }
    });
  }

  @override
  void dispose() {
    _enterController.dispose();
    _kenBurnsController.dispose();
    _pageController.dispose();
    super.dispose();
  }

  void _next() {
    if (_currentPage < _slides.length - 1) {
      _pageController.nextPage(
        duration: const Duration(milliseconds: 520),
        curve: Curves.easeOutCubic,
      );
    } else {
      _goToLogin();
    }
  }

  void _goToLogin() {
    final api = Provider.of<ApiService>(context, listen: false);
    Navigator.of(context).pushReplacement(
      PageRouteBuilder(
        transitionDuration: const Duration(milliseconds: 420),
        pageBuilder: (_, __, ___) => S1LoginScreen(api: api),
        transitionsBuilder: (_, animation, __, child) {
          final slide = Tween<Offset>(
            begin: const Offset(0.05, 0),
            end: Offset.zero,
          ).animate(CurvedAnimation(parent: animation, curve: Curves.easeOutCubic));
          return FadeTransition(
            opacity: animation,
            child: SlideTransition(position: slide, child: child),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isLast = _currentPage == _slides.length - 1;
    final activeSlide = _slides[_currentPage];

    return Scaffold(
      backgroundColor: _deepNavy,
      body: FadeTransition(
        opacity: _enterFade,
        child: Stack(
          fit: StackFit.expand,
          children: [
            // 1. Full-Bleed Photography with Ken Burns Zoom + Parallax
            PageView.builder(
              controller: _pageController,
              onPageChanged: (i) => setState(() => _currentPage = i),
              itemCount: _slides.length,
              itemBuilder: (ctx, i) {
                final slide = _slides[i];
                final delta = (_pageOffset - i).clamp(-1.0, 1.0);

                return AnimatedBuilder(
                  animation: _kenBurnsController,
                  builder: (context, child) {
                    final zoom = 1.04 + math.sin(_kenBurnsController.value * math.pi) * 0.04;
                    return ClipRect(
                      child: Transform.translate(
                        offset: Offset(-delta * 34, 0),
                        child: Transform.scale(
                          scale: zoom,
                          child: child,
                        ),
                      ),
                    );
                  },
                  child: Image.asset(
                    slide.imageAsset,
                    fit: BoxFit.cover,
                    width: double.infinity,
                    height: double.infinity,
                    gaplessPlayback: true,
                    filterQuality: FilterQuality.medium,
                  ),
                );
              },
            ),

            // 2. Smooth Editorial Gradient Scrim
            const IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    stops: [0.0, 0.20, 0.48, 0.76, 1.0],
                    colors: [
                      Color(0x66081140),
                      Color(0x00081140),
                      Color(0x14081140),
                      Color(0xD8081140),
                      Color(0xFA081140),
                    ],
                  ),
                ),
              ),
            ),

            // 3. Minimal Top-Right Skip Pill
            Positioned(
              top: 0,
              right: 0,
              child: SafeArea(
                bottom: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 14, 20, 8),
                  child: GestureDetector(
                    onTap: _goToLogin,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(22),
                        border: Border.all(color: Colors.white.withValues(alpha: 0.26)),
                      ),
                      child: const Text(
                        'Skip',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 13.5,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),

            // 4. Clean Bottom Editorial Typography & Controls
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(26, 0, 26, 28),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AnimatedSwitcher(
                        duration: const Duration(milliseconds: 340),
                        switchInCurve: Curves.easeOutCubic,
                        switchOutCurve: Curves.easeIn,
                        transitionBuilder: (child, anim) {
                          return FadeTransition(
                            opacity: anim,
                            child: SlideTransition(
                              position: Tween<Offset>(
                                begin: const Offset(0.0, 0.08),
                                end: Offset.zero,
                              ).animate(anim),
                              child: child,
                            ),
                          );
                        },
                        child: Column(
                          key: ValueKey(_currentPage),
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(20),
                                border: Border.all(color: Colors.white.withValues(alpha: 0.22)),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(activeSlide.chipIcon, color: _rollcallOrange, size: 15),
                                  const SizedBox(width: 7),
                                  Text(
                                    activeSlide.chipLabel,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 16),
                            Text(
                              activeSlide.title,
                              style: const TextStyle(
                                fontSize: 32,
                                fontWeight: FontWeight.w800,
                                color: Colors.white,
                                height: 1.12,
                                letterSpacing: -0.9,
                              ),
                            ),
                            const SizedBox(height: 12),
                            Text(
                              activeSlide.body,
                              style: TextStyle(
                                fontSize: 15,
                                color: Colors.white.withValues(alpha: 0.85),
                                height: 1.52,
                                fontWeight: FontWeight.w400,
                              ),
                            ),
                          ],
                        ),
                      ),

                      const SizedBox(height: 28),

                      // Bottom Row: Progress Pills + Primary CTA
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: List.generate(_slides.length, (idx) {
                              final active = idx == _currentPage;
                              return AnimatedContainer(
                                duration: const Duration(milliseconds: 280),
                                curve: Curves.easeOutCubic,
                                margin: const EdgeInsets.only(right: 6),
                                width: active ? 28 : 7,
                                height: 6,
                                decoration: BoxDecoration(
                                  color: active
                                      ? _rollcallOrange
                                      : Colors.white.withValues(alpha: 0.35),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                              );
                            }),
                          ),
                          GestureDetector(
                            onTap: _next,
                            child: AnimatedContainer(
                              duration: const Duration(milliseconds: 260),
                              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 15),
                              decoration: BoxDecoration(
                                color: isLast ? _rollcallOrange : _royalBlue,
                                borderRadius: BorderRadius.circular(28),
                                boxShadow: [
                                  BoxShadow(
                                    color: (isLast ? _rollcallOrange : _royalBlue)
                                        .withValues(alpha: 0.38),
                                    blurRadius: 18,
                                    offset: const Offset(0, 6),
                                  ),
                                ],
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    isLast ? 'Get Started' : 'Next',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 15,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  const Icon(
                                    Icons.arrow_forward_rounded,
                                    color: Colors.white,
                                    size: 18,
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
