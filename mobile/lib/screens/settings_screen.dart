import 'package:flutter/material.dart';
import '../services/app_preferences.dart';
import '../theme/app_design.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kAppBg,
      appBar: AppBar(
        backgroundColor: kAppBg,
        title: const Text('Settings & accessibility'),
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: kAppCardWhite,
              borderRadius: BorderRadius.circular(20),
              boxShadow: kCardShadow,
            ),
            child: ValueListenableBuilder<double>(
              valueListenable: AppPreferences.textScale,
              builder: (context, scale, _) => Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Text size',
                    style: TextStyle(
                      color: kAppTextDark,
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Adjust text throughout the app.',
                    style: TextStyle(color: kAppTextMuted, fontSize: 13),
                  ),
                  Slider(
                    value: scale,
                    min: 1.0,
                    max: 1.4,
                    divisions: 4,
                    label: '${(scale * 100).round()}%',
                    onChanged: (value) => AppPreferences.setTextScale(value),
                  ),
                  Text(
                    '${(scale * 100).round()}% text preview',
                    style: const TextStyle(
                      color: kAppTextDark,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: kAppCardWhite,
              borderRadius: BorderRadius.circular(20),
              boxShadow: kCardShadow,
            ),
            child: const Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.notifications_active_outlined, color: kAppTextDark),
                SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Notifications',
                        style: TextStyle(
                          color: kAppTextDark,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      SizedBox(height: 4),
                      Text(
                        'Manage device notification permission in your phone settings. Announcements are also available in the in-app notifications area.',
                        style: TextStyle(
                          color: kAppTextMuted,
                          fontSize: 12,
                          height: 1.4,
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
    );
  }
}
