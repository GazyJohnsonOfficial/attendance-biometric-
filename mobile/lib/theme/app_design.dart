import 'package:flutter/material.dart';

/// Design tokens: Sleek Black / Monochrome Theme
const Color kAppBlack = Color(0xFF111827); // Sleek modern black for primary buttons, active icons, titles
const Color kAppBlackDark = Color(0xFF1C1C1E);
const Color kAppBlackDeep = Color(0xFF000000);
const Color kAppBlackHalo = Color(0x14111827);

// Alias to maintain full compatibility across codebase without green
const Color kAppGreen = Color(0xFF111827);
const Color kAppGreenDark = Color(0xFF1C1C1E);
const Color kAppGreenDeep = Color(0xFF000000);
const Color kAppGreenHalo = Color(0x14111827);

const Color kAppBg = Color(0xFFF7F8FA); // Clean off-white background
const Color kAppCardWhite = Colors.white;

const Color kAppTextDark = Color(0xFF111827); // Deep black for titles and primary labels
const Color kAppTextMuted = Color(0xFF8E8E93); // Soft gray for captions and secondary details
const Color kAppTableHeader = Color(0xFF374151); // Dark charcoal table header pill

// Soft modern shadow for cards
const List<BoxShadow> kCardShadow = [
  BoxShadow(
    color: Color(0x0A000000),
    blurRadius: 16,
    offset: Offset(0, 4),
  ),
];

// Floating dock shadow
const List<BoxShadow> kDockShadow = [
  BoxShadow(
    color: Color(0x18000000),
    blurRadius: 24,
    offset: Offset(0, 8),
  ),
];
