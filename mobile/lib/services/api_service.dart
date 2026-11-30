import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import '../models/student_models.dart';

class ApiService {
  ApiService({String? baseUrl}) : baseUrl = baseUrl ?? _defaultBaseUrl;

  static const _configuredBaseUrl =
      String.fromEnvironment('API_BASE_URL', defaultValue: '');

  static String get _defaultBaseUrl {
    if (_configuredBaseUrl.isNotEmpty) return _configuredBaseUrl;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:3000/api';
    }
    return 'http://localhost:3000/api';
  }

  String baseUrl;
  String? authToken;
  StudentUser? currentUser;

  void setToken(String? token) {
    authToken = token;
    if (token == null) {
      currentUser = null;
    }
  }

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (authToken != null) 'Authorization': 'Bearer $authToken',
      };

  /// S2: Start Registration (Generate OTP)
  Future<Map<String, dynamic>> registerStart({
    required String fullName,
    required String indexNumber,
    required String email,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/auth/student/register/start'),
      headers: _headers,
      body: jsonEncode({
        'fullName': fullName,
        'indexNumber': indexNumber,
        'email': email,
      }),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not start registration.');
    }
    return data;
  }

  /// S2: Verify Registration OTP & Bind Device
  Future<StudentUser> registerVerify({
    required String indexNumber,
    required String email,
    required String code,
    required String password,
    required bool consentGiven,
    String? deviceId,
    String? deviceModel,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/auth/student/register/verify'),
      headers: _headers,
      body: jsonEncode({
        'indexNumber': indexNumber,
        'email': email,
        'code': code,
        'password': password,
        'consentGiven': consentGiven,
        'deviceId': deviceId ??
            'student_device_${DateTime.now().microsecondsSinceEpoch}',
        'deviceModel': deviceModel ??
            (kIsWeb ? 'Web Browser' : defaultTargetPlatform.name),
      }),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Registration verification failed.');
    }
    setToken(data['token']);
    currentUser = StudentUser.fromJson(data['user']);
    return currentUser!;
  }

  /// S3: Register Face Portrait (PDF §6 API Design)
  Future<Map<String, dynamic>> registerFacePortrait({
    required String indexNumber,
    required String photoBase64,
    String? portraitKey,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/me/face/register'),
      headers: _headers,
      body: jsonEncode({
        'indexNumber': indexNumber,
        'photo_base64': photoBase64,
        if (portraitKey != null) 'portraitKey': portraitKey,
      }),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not register face portrait.');
    }
    final user = currentUser;
    if (user != null &&
        user.indexNumber.toUpperCase() == indexNumber.toUpperCase()) {
      currentUser = StudentUser(
        id: user.id,
        indexNumber: user.indexNumber,
        fullName: user.fullName,
        email: user.email,
        faceEnrolled: data['faceEnrolled'] == true,
        boundDeviceId: user.boundDeviceId,
      );
    }
    return data;
  }

  /// S1: Login
  Future<StudentUser> login({
    required String indexOrEmail,
    required String password,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/auth/student/login'),
      headers: _headers,
      body: jsonEncode({
        'indexOrEmail': indexOrEmail,
        'password': password,
      }),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Login failed. Check your credentials.');
    }
    setToken(data['token']);
    currentUser = StudentUser(
      id: data['user']['id'] ?? 'user_1',
      indexNumber: data['user']['indexNumber'] ?? indexOrEmail,
      fullName: data['user']['fullName'] ?? 'Student',
      email: data['user']['email'] ?? indexOrEmail,
      faceEnrolled: data['user']['faceEnrolled'] == true,
      boundDeviceId: data['user']['boundDeviceId'],
    );
    return currentUser!;
  }

  /// S12: Claim Index Number Dispute
  Future<Map<String, dynamic>> claimIndexNumber({
    required String indexNumber,
    required String email,
    required String fullName,
    required String reason,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/auth/student/claim'),
      headers: _headers,
      body: jsonEncode({
        'indexNumber': indexNumber,
        'email': email,
        'fullName': fullName,
        'reason': reason,
      }),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not submit identity claim.');
    }
    return data;
  }

  /// S4: Get Enrolled Classes + Pending Photo Request Count
  Future<Map<String, dynamic>> getMyClassesSummary(String indexNumber) async {
    final res = await http.get(
      Uri.parse(
          '$baseUrl/v1/me/classes?indexNumber=${Uri.encodeComponent(indexNumber)}'),
      headers: _headers,
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not load classes.');
    }
    final rawList = data['classes'] as List? ?? [];
    final rawRequests = data['pendingPhotoRequests'] as List? ?? [];
    return {
      'classes': rawList
          .map((c) => EnrolledClass.fromJson(Map<String, dynamic>.from(c)))
          .toList(),
      'pendingPhotoRequestsCount':
          (data['pendingPhotoRequestsCount'] ?? 0) as int,
      'pendingPhotoRequests': rawRequests
          .map((request) =>
              PendingPhotoRequest.fromJson(Map<String, dynamic>.from(request)))
          .toList(),
    };
  }

  /// S4: Get Enrolled Classes
  Future<List<EnrolledClass>> getMyClasses(String indexNumber) async {
    final summary = await getMyClassesSummary(indexNumber);
    return summary['classes'] as List<EnrolledClass>;
  }

  /// S5: Approve or Decline Photo Release Request
  Future<Map<String, dynamic>> decidePhotoRelease({
    required bool approved,
    required String studentIndex,
    String? rosterStudentId,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/me/photo-release/decision'),
      headers: _headers,
      body: jsonEncode({
        'approved': approved,
        'studentIndex': studentIndex,
        if (rosterStudentId != null) 'rosterStudentId': rosterStudentId,
      }),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(
          data['error'] ?? 'Could not update photo release decision.');
    }
    return data;
  }

  /// S11: Request Photo Re-capture
  Future<Map<String, dynamic>> requestPhotoRecapture(
      String studentIndex) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/me/recapture/request'),
      headers: _headers,
      body: jsonEncode({'studentIndex': studentIndex}),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not submit re-capture request.');
    }
    return data;
  }

  /// S11: Request Device Re-bind
  Future<Map<String, dynamic>> requestDeviceRebind(String studentIndex) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/me/device/rebind-request'),
      headers: _headers,
      body: jsonEncode({'studentIndex': studentIndex}),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not submit re-bind request.');
    }
    return data;
  }

  /// S6 & S7: Start Check-In (Validate Code, Receive Nonce + Liveness Prompt)
  Future<CheckinChallenge> startCheckin({
    required String code,
    required String indexNumber,
    String? deviceId,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/checkin/start'),
      headers: _headers,
      body: jsonEncode({
        'code': code,
        'indexNumber': indexNumber,
        if (deviceId != null) 'deviceId': deviceId,
      }),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      final err = data['error'];
      throw Exception(
          err is Map ? (err['message'] ?? 'Check-in failed') : err.toString());
    }
    return CheckinChallenge.fromJson(data);
  }

  /// S7 & S8: Submit Check-In
  Future<CheckinResult> submitCheckin({
    required String challengeId,
    required String indexNumber,
    double? latitude,
    double? longitude,
    double? accuracyM,
    bool mockLocation = false,
    bool livenessCompleted = true,
    String? photoKey,
  }) async {
    late final http.Response res;
    try {
      res = await http
          .post(
            Uri.parse('$baseUrl/v1/checkin/submit'),
            headers: _headers,
            body: jsonEncode({
              'challenge_id': challengeId,
              'indexNumber': indexNumber,
              'latitude': latitude,
              'longitude': longitude,
              'accuracy_m': accuracyM,
              'mock_location': mockLocation,
              'liveness_completed': livenessCompleted,
              'photoKey': photoKey ?? 'yaw-checkin-wide',
            }),
          )
          .timeout(const Duration(seconds: 15));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the attendance service: ${e.message}');
    } on TimeoutException {
      throw ApiNetworkException(
          'The attendance service did not respond in time.');
    }
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      final err = data['error'];
      throw Exception(err is Map
          ? (err['message'] ?? 'Submission rejected')
          : err.toString());
    }
    return CheckinResult.fromJson(data);
  }

  /// S9: Attendance History
  Future<Map<String, dynamic>> getAttendanceHistory(String indexNumber) async {
    final res = await http.get(
      Uri.parse(
          '$baseUrl/v1/me/attendance?indexNumber=${Uri.encodeComponent(indexNumber)}'),
      headers: _headers,
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not fetch history.');
    }
    return data;
  }
}

class ApiNetworkException implements Exception {
  final String message;

  const ApiNetworkException(this.message);

  @override
  String toString() => message;
}
