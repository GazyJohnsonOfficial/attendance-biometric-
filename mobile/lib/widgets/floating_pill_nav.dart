import 'package:flutter/material.dart';
import '../theme/app_design.dart';

class FloatingPillNav extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int> onTap;

  const FloatingPillNav({
    super.key,
    required this.currentIndex,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final items = [
      (Icons.home_rounded, 'Home'),
      (Icons.access_time_filled_rounded, 'Attendance'),
      (Icons.report_problem_outlined, 'Identity claim'),
      (Icons.folder_outlined, 'History'),
      (Icons.person_rounded, 'Profile'),
    ];

    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(24, 0, 24, 14),
        child: Center(
          heightFactor: 1.0,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            decoration: BoxDecoration(
              color: kAppCardWhite,
              borderRadius: BorderRadius.circular(36),
              boxShadow: kDockShadow,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: List.generate(items.length, (i) {
                final active = i == currentIndex;
                final item = items[i];
                return Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: GestureDetector(
                    onTap: () => onTap(i),
                    behavior: HitTestBehavior.opaque,
                    child: Semantics(
                      label: item.$2,
                      button: true,
                      selected: active,
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 200),
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: active ? kAppBlack : Colors.transparent,
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          item.$1,
                          color: active ? Colors.white : kAppTextMuted,
                          size: 21,
                        ),
                      ),
                    ),
                  ),
                );
              }),
            ),
          ),
        ),
      ),
    );
  }
}
