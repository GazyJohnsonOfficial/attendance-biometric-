import 'package:flutter/material.dart';
import '../theme/app_design.dart';

enum RollcallSkeletonType {
  home,
  courses,
  history,
  profile,
  generic,
}

/// Page-aware layout skeleton + centered ROLLCALLGO logo preloader.
/// Displays a calm preview of the page structure while data loads,
/// replacing bare spinning indicators with a branded reveal.
class RollcallPageLoader extends StatefulWidget {
  final RollcallSkeletonType type;
  final bool showLogoOverlay;
  final EdgeInsetsGeometry? padding;

  const RollcallPageLoader({
    super.key,
    required this.type,
    this.showLogoOverlay = true,
    this.padding,
  });

  @override
  State<RollcallPageLoader> createState() => _RollcallPageLoaderState();
}

class _RollcallPageLoaderState extends State<RollcallPageLoader>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1450),
    )..repeat();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final t = _controller.value;
        final shimmerAlignX = -1.6 + (t * 3.2);
        final pulse = 0.96 + (0.04 * (0.5 - (t - 0.5).abs()) * 2);

        return Stack(
          fit: StackFit.expand,
          children: [
            SingleChildScrollView(
              physics: const NeverScrollableScrollPhysics(),
              padding: widget.padding ??
                  const EdgeInsets.fromLTRB(20, 10, 20, 110),
              child: _buildSkeletonLayout(shimmerAlignX),
            ),
            if (widget.showLogoOverlay)
              IgnorePointer(
                child: Align(
                  alignment: const Alignment(0, -0.08),
                  child: Transform.scale(
                    scale: pulse,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 22,
                        vertical: 16,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.95),
                        borderRadius: BorderRadius.circular(26),
                        boxShadow: const [
                          BoxShadow(
                            color: Color(0x14081140),
                            blurRadius: 28,
                            offset: Offset(0, 10),
                          ),
                        ],
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Image.asset(
                            'assets/images/rollcallgo_logo.png',
                            height: 52,
                            fit: BoxFit.contain,
                          ),
                          const SizedBox(height: 10),
                          SizedBox(
                            width: 76,
                            height: 3.5,
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(4),
                              child: Stack(
                                fit: StackFit.expand,
                                children: [
                                  const ColoredBox(color: Color(0xFFE8EEF8)),
                                  FractionallySizedBox(
                                    alignment: Alignment(
                                      -1.2 + (t * 2.4),
                                      0,
                                    ),
                                    widthFactor: 0.48,
                                    child: Container(
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(4),
                                        gradient: const LinearGradient(
                                          colors: [
                                            kAppRoyalBlue,
                                            kAppRollcallOrange,
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _shimmerBox({
    double? width,
    required double height,
    double radius = 14,
    required double alignX,
    bool dark = false,
  }) {
    final baseColor =
        dark ? const Color(0xFF0E1B5C) : const Color(0xFFE9EEF7);
    final highlightColor =
        dark ? const Color(0xFF1E328A) : const Color(0xFFF6F9FF);

    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        gradient: LinearGradient(
          begin: Alignment(alignX - 0.9, -0.2),
          end: Alignment(alignX + 0.9, 0.2),
          colors: [baseColor, highlightColor, baseColor],
        ),
      ),
    );
  }

  Widget _skeletonCard({
    required double alignX,
    required Widget child,
    EdgeInsetsGeometry padding = const EdgeInsets.all(18),
    double radius = 24,
  }) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(radius),
        boxShadow: kCardShadow,
      ),
      child: child,
    );
  }

  Widget _buildSkeletonLayout(double alignX) {
    switch (widget.type) {
      case RollcallSkeletonType.home:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                _shimmerBox(width: 44, height: 44, radius: 22, alignX: alignX),
                const SizedBox(width: 12),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _shimmerBox(
                        width: 78, height: 10, radius: 6, alignX: alignX),
                    const SizedBox(height: 6),
                    _shimmerBox(
                        width: 124, height: 16, radius: 8, alignX: alignX),
                  ],
                ),
                const Spacer(),
                _shimmerBox(width: 44, height: 44, radius: 22, alignX: alignX),
              ],
            ),
            const SizedBox(height: 16),
            _shimmerBox(height: 56, radius: 20, alignX: alignX),
            const SizedBox(height: 18),
            _shimmerBox(width: 220, height: 28, radius: 10, alignX: alignX),
            const SizedBox(height: 8),
            _shimmerBox(width: 160, height: 28, radius: 10, alignX: alignX),
            const SizedBox(height: 10),
            _shimmerBox(width: 240, height: 14, radius: 7, alignX: alignX),
            const SizedBox(height: 18),
            Row(
              children: [
                Expanded(
                  child: _shimmerBox(height: 48, radius: 24, alignX: alignX),
                ),
                const SizedBox(width: 10),
                _shimmerBox(width: 48, height: 48, radius: 18, alignX: alignX),
              ],
            ),
            const SizedBox(height: 18),
            _shimmerBox(height: 164, radius: 26, alignX: alignX, dark: true),
            const SizedBox(height: 20),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: List.generate(
                7,
                (_) => _shimmerBox(
                  width: 38,
                  height: 54,
                  radius: 19,
                  alignX: alignX,
                ),
              ),
            ),
            const SizedBox(height: 18),
            _skeletonCard(
              alignX: alignX,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _shimmerBox(width: 90, height: 22, radius: 11, alignX: alignX),
                  const SizedBox(height: 12),
                  _shimmerBox(width: 210, height: 16, radius: 8, alignX: alignX),
                  const SizedBox(height: 8),
                  _shimmerBox(width: 150, height: 12, radius: 6, alignX: alignX),
                ],
              ),
            ),
          ],
        );

      case RollcallSkeletonType.courses:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _skeletonCard(
              alignX: alignX,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      _shimmerBox(
                          width: 50, height: 50, radius: 16, alignX: alignX),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            _shimmerBox(
                                width: 170,
                                height: 17,
                                radius: 8,
                                alignX: alignX),
                            const SizedBox(height: 7),
                            _shimmerBox(
                                width: 120,
                                height: 12,
                                radius: 6,
                                alignX: alignX),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child:
                            _shimmerBox(height: 44, radius: 14, alignX: alignX),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child:
                            _shimmerBox(height: 44, radius: 14, alignX: alignX),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            _shimmerBox(height: 48, radius: 22, alignX: alignX),
            const SizedBox(height: 16),
            ...List.generate(
              3,
              (_) => Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: _skeletonCard(
                  alignX: alignX,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          _shimmerBox(
                              width: 72,
                              height: 24,
                              radius: 10,
                              alignX: alignX),
                          const SizedBox(width: 8),
                          _shimmerBox(
                              width: 76,
                              height: 24,
                              radius: 10,
                              alignX: alignX),
                        ],
                      ),
                      const SizedBox(height: 12),
                      _shimmerBox(
                          width: 190, height: 17, radius: 8, alignX: alignX),
                      const SizedBox(height: 8),
                      _shimmerBox(
                          width: 140, height: 12, radius: 6, alignX: alignX),
                    ],
                  ),
                ),
              ),
            ),
          ],
        );

      case RollcallSkeletonType.history:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _skeletonCard(
              alignX: alignX,
              child: Row(
                children: [
                  _shimmerBox(
                      width: 82, height: 82, radius: 41, alignX: alignX),
                  const SizedBox(width: 18),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _shimmerBox(
                            width: 150, height: 18, radius: 8, alignX: alignX),
                        const SizedBox(height: 8),
                        _shimmerBox(
                            width: 110, height: 12, radius: 6, alignX: alignX),
                        const SizedBox(height: 10),
                        _shimmerBox(
                            width: 180, height: 10, radius: 5, alignX: alignX),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: List.generate(
                4,
                (i) => Expanded(
                  child: Padding(
                    padding: EdgeInsets.only(right: i < 3 ? 8 : 0),
                    child: _shimmerBox(height: 62, radius: 18, alignX: alignX),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 14),
            _shimmerBox(height: 66, radius: 22, alignX: alignX),
            const SizedBox(height: 16),
            _skeletonCard(
              alignX: alignX,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _shimmerBox(
                      width: 110, height: 22, radius: 10, alignX: alignX),
                  const SizedBox(height: 12),
                  _shimmerBox(
                      width: 200, height: 16, radius: 8, alignX: alignX),
                  const SizedBox(height: 8),
                  _shimmerBox(height: 8, radius: 4, alignX: alignX),
                ],
              ),
            ),
          ],
        );

      case RollcallSkeletonType.profile:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _skeletonCard(
              alignX: alignX,
              child: Column(
                children: [
                  _shimmerBox(
                      width: 82, height: 82, radius: 41, alignX: alignX),
                  const SizedBox(height: 14),
                  _shimmerBox(
                      width: 160, height: 20, radius: 9, alignX: alignX),
                  const SizedBox(height: 8),
                  _shimmerBox(
                      width: 200, height: 13, radius: 6, alignX: alignX),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      Expanded(
                        child:
                            _shimmerBox(height: 52, radius: 16, alignX: alignX),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child:
                            _shimmerBox(height: 52, radius: 16, alignX: alignX),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            _skeletonCard(
              alignX: alignX,
              child: Column(
                children: List.generate(
                  3,
                  (i) => Padding(
                    padding: EdgeInsets.only(bottom: i < 2 ? 14 : 0),
                    child: Row(
                      children: [
                        _shimmerBox(
                            width: 40, height: 40, radius: 12, alignX: alignX),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              _shimmerBox(
                                  width: 140,
                                  height: 14,
                                  radius: 7,
                                  alignX: alignX),
                              const SizedBox(height: 6),
                              _shimmerBox(
                                  width: 90,
                                  height: 11,
                                  radius: 5,
                                  alignX: alignX),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        );

      case RollcallSkeletonType.generic:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _shimmerBox(height: 128, radius: 24, alignX: alignX),
            const SizedBox(height: 14),
            _shimmerBox(height: 92, radius: 22, alignX: alignX),
            const SizedBox(height: 14),
            _shimmerBox(height: 92, radius: 22, alignX: alignX),
          ],
        );
    }
  }
}

/// Compact inline shimmer row with the ROLLCALLGO icon badge for form controls
/// like department dropdown loading.
class RollcallInlineSkeletonBar extends StatefulWidget {
  final String label;
  const RollcallInlineSkeletonBar({
    super.key,
    required this.label,
  });

  @override
  State<RollcallInlineSkeletonBar> createState() =>
      _RollcallInlineSkeletonBarState();
}

class _RollcallInlineSkeletonBarState extends State<RollcallInlineSkeletonBar>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1350),
    )..repeat();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final alignX = -1.5 + (_controller.value * 3.0);
        return Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(28),
            gradient: LinearGradient(
              begin: Alignment(alignX - 0.8, 0),
              end: Alignment(alignX + 0.8, 0),
              colors: const [
                Color(0xFFF1F5FA),
                Color(0xFFFFFFFF),
                Color(0xFFF1F5FA),
              ],
            ),
            boxShadow: kCardShadow,
          ),
          child: Row(
            children: [
              Image.asset(
                'assets/images/rollcallgo_logo.png',
                height: 22,
                fit: BoxFit.contain,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  widget.label,
                  style: const TextStyle(
                    fontSize: 13.5,
                    color: kAppTextMuted,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// Branded camera-preparation card replacing bare white spinners while the
/// front camera initializes on enrollment or liveness check-in.
class RollcallCameraPlaceholder extends StatefulWidget {
  final String label;
  const RollcallCameraPlaceholder({
    super.key,
    this.label = 'Preparing camera...',
  });

  @override
  State<RollcallCameraPlaceholder> createState() =>
      _RollcallCameraPlaceholderState();
}

class _RollcallCameraPlaceholderState extends State<RollcallCameraPlaceholder>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Center(
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, child) {
          final scale = 0.96 + (0.04 * _controller.value);
          return Transform.scale(scale: scale, child: child);
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 18),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(24),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                ),
                child: Image.asset(
                  'assets/images/rollcallgo_logo.png',
                  height: 40,
                  fit: BoxFit.contain,
                ),
              ),
              const SizedBox(height: 12),
              Text(
                widget.label,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
