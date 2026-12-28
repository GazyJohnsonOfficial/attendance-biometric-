import 'package:flutter/material.dart';
import '../services/app_preferences.dart';
import '../theme/app_design.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kAppBg,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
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
                        color: kAppDeepNavy,
                        size: 26,
                      ),
                    ),
                  ),
                  const Expanded(
                    child: Text(
                      'Settings & accessibility',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                        color: kAppDeepNavy,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  const SizedBox(width: 44),
                ],
              ),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
                children: [
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: kAppCardWhite,
                      borderRadius: BorderRadius.circular(22),
                      boxShadow: kCardShadow,
                    ),
                    child: ValueListenableBuilder<double>(
                      valueListenable: AppPreferences.textScale,
                      builder: (context, scale, _) => Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Container(
                                width: 42,
                                height: 42,
                                decoration: BoxDecoration(
                                  color: kAppRoyalBlue.withValues(alpha: 0.1),
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: const Icon(
                                  Icons.text_fields_rounded,
                                  color: kAppRoyalBlue,
                                  size: 22,
                                ),
                              ),
                              const SizedBox(width: 12),
                              const Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      'Text size',
                                      style: TextStyle(
                                        color: kAppTextDark,
                                        fontSize: 16,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    SizedBox(height: 2),
                                    Text(
                                      'Adjust text throughout the app.',
                                      style: TextStyle(
                                        color: kAppTextMuted,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          SliderTheme(
                            data: SliderTheme.of(context).copyWith(
                              activeTrackColor: kAppRoyalBlue,
                              inactiveTrackColor: const Color(0xFFE2E8F0),
                              thumbColor: kAppDeepNavy,
                              overlayColor:
                                  kAppRoyalBlue.withValues(alpha: 0.14),
                            ),
                            child: Slider(
                              value: scale,
                              min: 1.0,
                              max: 1.4,
                              divisions: 4,
                              label: '${(scale * 100).round()}%',
                              onChanged: (value) =>
                                  AppPreferences.setTextScale(value),
                            ),
                          ),
                          Text(
                            '${(scale * 100).round()}% text preview',
                            style: const TextStyle(
                              color: kAppDeepNavy,
                              fontWeight: FontWeight.w700,
                              fontSize: 13,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: kAppCardWhite,
                      borderRadius: BorderRadius.circular(22),
                      boxShadow: kCardShadow,
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 42,
                          height: 42,
                          decoration: BoxDecoration(
                            color: kAppRollcallOrange.withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(
                            Icons.notifications_active_outlined,
                            color: kAppRollcallOrange,
                            size: 22,
                          ),
                        ),
                        const SizedBox(width: 12),
                        const Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Notifications',
                                style: TextStyle(
                                  color: kAppTextDark,
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              SizedBox(height: 4),
                              Text(
                                'Manage device notification permission in your phone settings. Announcements are also available in the in-app notifications area.',
                                style: TextStyle(
                                  color: kAppTextMuted,
                                  fontSize: 12.5,
                                  height: 1.45,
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
          ],
        ),
      ),
    );
  }
}
