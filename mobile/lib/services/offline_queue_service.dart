import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';
import 'api_service.dart';
import '../models/student_models.dart';

class QueuedCheckinItem {
  final String id;
  final String courseCode;
  final String code;
  final String indexNumber;
  final DateTime queuedAt;
  final double? latitude;
  final double? longitude;
  final double? accuracyM;
  final bool mockLocation;
  final bool livenessCompleted;
  final String photoKey;

  QueuedCheckinItem({
    required this.id,
    required this.courseCode,
    required this.code,
    required this.indexNumber,
    required this.queuedAt,
    this.latitude,
    this.longitude,
    this.accuracyM,
    this.mockLocation = false,
    this.livenessCompleted = true,
    this.photoKey = 'yaw-checkin-wide',
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'courseCode': courseCode,
        'code': code,
        'indexNumber': indexNumber,
        'queuedAt': queuedAt.toIso8601String(),
        'latitude': latitude,
        'longitude': longitude,
        'accuracyM': accuracyM,
        'mockLocation': mockLocation,
        'livenessCompleted': livenessCompleted,
        'photoKey': photoKey,
      };

  factory QueuedCheckinItem.fromJson(Map<String, dynamic> json) =>
      QueuedCheckinItem(
        id: json['id'] as String? ?? const Uuid().v4(),
        courseCode: json['courseCode'] as String? ?? 'CS 305',
        code: json['code'] as String? ?? '',
        indexNumber: json['indexNumber'] as String? ?? '',
        queuedAt: DateTime.tryParse(json['queuedAt'] as String? ?? '') ??
            DateTime.now(),
        latitude: (json['latitude'] as num?)?.toDouble(),
        longitude: (json['longitude'] as num?)?.toDouble(),
        accuracyM: (json['accuracyM'] as num?)?.toDouble(),
        mockLocation: json['mockLocation'] as bool? ?? false,
        livenessCompleted: json['livenessCompleted'] as bool? ?? true,
        photoKey: json['photoKey'] as String? ?? 'yaw-checkin-wide',
      );
}

class OfflineQueueService extends ChangeNotifier {
  static const String _storageKey = 'offline_attendance_queue_v1';
  final ApiService? api;

  List<QueuedCheckinItem> items = [];

  OfflineQueueService([this.api]) {
    loadQueue();
  }

  Future<void> loadQueue() async {
    items = await getAll();
    notifyListeners();
  }

  /// Save a new queued check-in to device disk
  static Future<QueuedCheckinItem> save({
    required String courseCode,
    required String code,
    required String indexNumber,
    double? latitude,
    double? longitude,
    double? accuracyM,
    bool mockLocation = false,
    bool livenessCompleted = true,
    String photoKey = 'yaw-checkin-wide',
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final items = await getAll();

    final item = QueuedCheckinItem(
      id: const Uuid().v4(),
      courseCode: courseCode,
      code: code,
      indexNumber: indexNumber,
      queuedAt: DateTime.now(),
      latitude: latitude,
      longitude: longitude,
      accuracyM: accuracyM,
      mockLocation: mockLocation,
      livenessCompleted: livenessCompleted,
      photoKey: photoKey,
    );

    items.insert(0, item);
    final rawList = items.map((e) => jsonEncode(e.toJson())).toList();
    await prefs.setStringList(_storageKey, rawList);
    return item;
  }

  /// Retrieve all persistent queued check-ins from disk
  static Future<List<QueuedCheckinItem>> getAll() async {
    final prefs = await SharedPreferences.getInstance();
    final rawList = prefs.getStringList(_storageKey) ?? [];
    final List<QueuedCheckinItem> results = [];
    for (final s in rawList) {
      try {
        final Map<String, dynamic> data = jsonDecode(s);
        results.add(QueuedCheckinItem.fromJson(data));
      } catch (_) {}
    }
    return results;
  }

  /// Remove a successfully submitted item
  static Future<void> remove(String id) async {
    final prefs = await SharedPreferences.getInstance();
    final items = await getAll();
    items.removeWhere((element) => element.id == id);
    final rawList = items.map((e) => jsonEncode(e.toJson())).toList();
    await prefs.setStringList(_storageKey, rawList);
  }

  /// Clear all queued items
  static Future<void> clearAll() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_storageKey);
  }

  /// Attempt to submit a single queued item to the server
  static Future<CheckinResult> retryItem(
      QueuedCheckinItem item, ApiService api) async {
    final challenge = await api.startCheckin(
      code: item.code,
      deviceId: api.currentUser?.boundDeviceId,
    );

    final result = await api.submitCheckin(
      challengeId: challenge.challengeId,
      nonce: challenge.nonce,
      latitude: item.latitude,
      longitude: item.longitude,
      accuracyM: item.accuracyM,
      mockLocation: item.mockLocation,
      livenessCompleted: item.livenessCompleted,
      photoKey: item.photoKey,
    );

    await remove(item.id);
    return result;
  }
}
