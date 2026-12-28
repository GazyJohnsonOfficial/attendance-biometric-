import 'package:flutter/material.dart';
import '../theme/app_design.dart';

enum RollcallSkeletonType {
  home,
  courses,
  history,
  profile,
  generic,
}

/// Pure page-aware shimmering skeleton screen shown while page data loads,
/// giving an immediate wireframe preview of the layout without spinners or
/// floating logo overlays.
class RollcallPageLoader extends StatefulWidget {
  final RollcallSkeletonType type;
  final EdgeInsetsGeometry? padding;

  const RollcallPageLoader({
    super.key,
    required this.type,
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
      duration: const Duration(milliseconds: 1400),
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
        final alignX = -1.7 + (_controller.value * 3.4);
        return SingleChildScrollView(
          physics: const NeverScrollableScrollPhysics(),
          padding: widget.padding ??
              const EdgeInsets.fromLTRB(20, 10, 20, 110),
          child: _buildSkeletonLayout(alignX),
        );
      },
    );
  }

  Widget _shimmerBox({
    double? width,
    required double height,
    double radius = 12,
    required double alignX,
    bool dark = false,
  }) {
    final baseColor =
        dark ? const Color(0xFF15256E) : const Color(0xFFE7EDF7);
    final highlightColor =
        dark ? const Color(0xFF2841A8) : const Color(0xFFF6F9FF);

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
            // Header row (avatar + greeting + notification bell)
            Row(
              children: [
                _shimmerBox(width: 44, height: 44, radius: 22, alignX: alignX),
                const SizedBox(width: 12),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _shimmerBox(
                        width: 72, height: 10, radius: 5, alignX: alignX),
                    const SizedBox(height: 6),
                    _shimmerBox(
                        width: 118, height: 16, radius: 8, alignX: alignX),
                  ],
                ),
                const Spacer(),
                _shimmerBox(width: 44, height: 44, radius: 22, alignX: alignX),
              ],
            ),
            const SizedBox(height: 16),

            // Academic term card
            _skeletonCard(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              radius: 20,
              child: Row(
                children: [
                  _shimmerBox(
                      width: 34, height: 34, radius: 11, alignX: alignX),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _shimmerBox(
                            width: 138, height: 13, radius: 6, alignX: alignX),
                        const SizedBox(height: 5),
                        _shimmerBox(
                            width: 96, height: 10, radius: 5, alignX: alignX),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),

            // Headline + subhead
            _shimmerBox(width: 215, height: 28, radius: 10, alignX: alignX),
            const SizedBox(height: 8),
            _shimmerBox(width: 165, height: 28, radius: 10, alignX: alignX),
            const SizedBox(height: 10),
            _shimmerBox(width: 230, height: 13, radius: 6, alignX: alignX),
            const SizedBox(height: 18),

            // Search + filter button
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

            // Deep navy feature attendance banner skeleton
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(26),
                gradient: const LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [kAppDeepNavy, Color(0xFF0E2375)],
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _shimmerBox(
                    width: 120,
                    height: 18,
                    radius: 9,
                    alignX: alignX,
                    dark: true,
                  ),
                  const SizedBox(height: 14),
                  _shimmerBox(
                    width: 210,
                    height: 20,
                    radius: 9,
                    alignX: alignX,
                    dark: true,
                  ),
                  const SizedBox(height: 8),
                  _shimmerBox(
                    width: 168,
                    height: 12,
                    radius: 6,
                    alignX: alignX,
                    dark: true,
                  ),
                  const SizedBox(height: 16),
                  _shimmerBox(
                    width: 136,
                    height: 36,
                    radius: 18,
                    alignX: alignX,
                    dark: true,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 22),

            // Schedule strip
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _shimmerBox(width: 128, height: 18, radius: 8, alignX: alignX),
                _shimmerBox(width: 78, height: 14, radius: 7, alignX: alignX),
              ],
            ),
            const SizedBox(height: 14),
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
            const SizedBox(height: 16),

            // Upcoming lecture card skeleton
            _skeletonCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      _shimmerBox(
                          width: 66, height: 22, radius: 10, alignX: alignX),
                      const SizedBox(width: 8),
                      _shimmerBox(
                          width: 78, height: 22, radius: 10, alignX: alignX),
                    ],
                  ),
                  const SizedBox(height: 12),
                  _shimmerBox(
                      width: 200, height: 16, radius: 8, alignX: alignX),
                  const SizedBox(height: 8),
                  _shimmerBox(
                      width: 145, height: 12, radius: 6, alignX: alignX),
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
                          width: 195, height: 17, radius: 8, alignX: alignX),
                      const SizedBox(height: 8),
                      _shimmerBox(
                          width: 145, height: 12, radius: 6, alignX: alignX),
                      const SizedBox(height: 14),
                      Align(
                        alignment: Alignment.centerRight,
                        child: _shimmerBox(
                            width: 102, height: 28, radius: 14, alignX: alignX),
                      ),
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
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      _shimmerBox(
                          width: 140, height: 24, radius: 12, alignX: alignX),
                      _shimmerBox(
                          width: 74, height: 24, radius: 12, alignX: alignX),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      _shimmerBox(
                          width: 82, height: 82, radius: 41, alignX: alignX),
                      const SizedBox(width: 18),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            _shimmerBox(
                                width: 150,
                                height: 18,
                                radius: 8,
                                alignX: alignX),
                            const SizedBox(height: 8),
                            _shimmerBox(
                                width: 112,
                                height: 12,
                                radius: 6,
                                alignX: alignX),
                            const SizedBox(height: 10),
                            _shimmerBox(
                                width: 180,
                                height: 10,
                                radius: 5,
                                alignX: alignX),
                          ],
                        ),
                      ),
                    ],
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
                    child: _skeletonCard(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 10, vertical: 12),
                      radius: 18,
                      child: Column(
                        children: [
                          _shimmerBox(
                              width: 28,
                              height: 16,
                              radius: 6,
                              alignX: alignX),
                          const SizedBox(height: 6),
                          _shimmerBox(
                              width: 44,
                              height: 10,
                              radius: 5,
                              alignX: alignX),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 14),
            _skeletonCard(
              padding: const EdgeInsets.all(16),
              radius: 22,
              child: Row(
                children: [
                  _shimmerBox(
                      width: 38, height: 38, radius: 12, alignX: alignX),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _shimmerBox(
                            width: 130, height: 15, radius: 7, alignX: alignX),
                        const SizedBox(height: 6),
                        _shimmerBox(
                            width: 160, height: 10, radius: 5, alignX: alignX),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            _skeletonCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _shimmerBox(
                      width: 112, height: 22, radius: 10, alignX: alignX),
                  const SizedBox(height: 12),
                  _shimmerBox(
                      width: 195, height: 16, radius: 8, alignX: alignX),
                  const SizedBox(height: 10),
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
              child: Column(
                children: [
                  _shimmerBox(
                      width: 82, height: 82, radius: 41, alignX: alignX),
                  const SizedBox(height: 14),
                  _shimmerBox(
                      width: 156, height: 20, radius: 9, alignX: alignX),
                  const SizedBox(height: 8),
                  _shimmerBox(
                      width: 196, height: 13, radius: 6, alignX: alignX),
                  const SizedBox(height: 12),
                  _shimmerBox(
                      width: 132, height: 26, radius: 13, alignX: alignX),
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
              child: Column(
                children: List.generate(
                  4,
                  (i) => Padding(
                    padding: EdgeInsets.only(bottom: i < 3 ? 16 : 0),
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
                                  width: 108,
                                  height: 11,
                                  radius: 5,
                                  alignX: alignX),
                              const SizedBox(height: 6),
                              _shimmerBox(
                                  width: 175,
                                  height: 14,
                                  radius: 7,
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
            _skeletonCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _shimmerBox(
                      width: 140, height: 18, radius: 8, alignX: alignX),
                  const SizedBox(height: 10),
                  _shimmerBox(height: 12, radius: 6, alignX: alignX),
                  const SizedBox(height: 8),
                  _shimmerBox(
                      width: 180, height: 12, radius: 6, alignX: alignX),
                ],
              ),
            ),
            const SizedBox(height: 14),
            _skeletonCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _shimmerBox(
                      width: 160, height: 16, radius: 8, alignX: alignX),
                  const SizedBox(height: 10),
                  _shimmerBox(height: 44, radius: 14, alignX: alignX),
                ],
              ),
            ),
          ],
        );
    }
  }
}

/// Compact inline shimmer bar for form controls like department loading.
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
          constraints: const BoxConstraints(minHeight: 55),
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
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
          ),
          child: Row(
            children: [
              const Icon(
                Icons.account_balance_outlined,
                color: kAppTextMuted,
                size: 19,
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

/// Clean translucent viewfinder placeholder while the camera initializes.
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
          final opacity = 0.65 + (0.35 * _controller.value);
          return Opacity(opacity: opacity, child: child);
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 16),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(22),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.camera_alt_outlined,
                color: Colors.white,
                size: 30,
              ),
              const SizedBox(height: 10),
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
