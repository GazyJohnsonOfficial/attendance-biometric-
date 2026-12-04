import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

class AppPreferences {
  static const _textScaleKey = 'rollcallgo.student.text_scale';
  static final ValueNotifier<double> textScale = ValueNotifier(1.0);

  static Future<void> load() async {
    final preferences = await SharedPreferences.getInstance();
    textScale.value = preferences.getDouble(_textScaleKey) ?? 1.0;
  }

  static Future<void> setTextScale(double value) async {
    final clamped = value.clamp(1.0, 1.4).toDouble();
    final preferences = await SharedPreferences.getInstance();
    await preferences.setDouble(_textScaleKey, clamped);
    textScale.value = clamped;
  }
}
