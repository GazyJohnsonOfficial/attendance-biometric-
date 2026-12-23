import 'package:flutter/material.dart';

/// Design tokens: Unified ROLLCALLGO Theme (Deep Navy, Royal Blue, Rollcall Orange)
const Color kAppDeepNavy = Color(0xFF081140);
const Color kAppRoyalBlue = Color(0xFF2563EB);
const Color kAppRollcallOrange = Color(0xFFF59E0B);

const Color kAppBlack = kAppDeepNavy; // Primary buttons, active icons, titles
const Color kAppBlackDark = Color(0xFF0F172A);
const Color kAppBlackDeep = Color(0xFF050A24);
const Color kAppBlackHalo = Color(0x18081140);

// Alias to maintain full compatibility across codebase
const Color kAppGreen = kAppRoyalBlue;
const Color kAppGreenDark = Color(0xFF1D4ED8);
const Color kAppGreenDeep = kAppDeepNavy;
const Color kAppGreenHalo = Color(0x182563EB);

const Color kAppBg = Color(0xFFF6F8FC); // Clean airy off-white background
const Color kAppCardWhite = Colors.white;

const Color kAppTextDark = Color(0xFF0B1120); // Deep navy-black for titles
const Color kAppTextMuted = Color(0xFF64748B); // Cool slate for captions
const Color kAppTableHeader = Color(0xFF1E293B); // Slate-navy table header pill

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
