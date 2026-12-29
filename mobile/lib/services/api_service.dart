import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../models/student_models.dart';

class ApiService {
  ApiService({String? baseUrl}) : baseUrl = baseUrl ?? _defaultBaseUrl;

  static const _secureStorage = FlutterSecureStorage();
  static const _sessionTokenKey = 'rollcallgo.student.session_token';
  static const _sessionUserKey = 'rollcallgo.student.session_user';
  static const _biometricIndexKey = 'rollcallgo.student.biometric_index';
  static const _biometricPasswordKey = 'rollcallgo.student.biometric_password';
  static const _configuredBaseUrl =
      String.fromEnvironment('API_BASE_URL', defaultValue: '');
  static const _productionBaseUrl =
      'https://attendance-biometric-jv0q.onrender.com/api';

  static String get _defaultBaseUrl {
    if (_configuredBaseUrl.isNotEmpty) return _configuredBaseUrl;
    if (kIsWeb) return '/api';
    if (kReleaseMode) return _productionBaseUrl;
    if (defaultTargetPlatform == TargetPlatform.android) {
      // Use computer's IP for physical device (192.168.100.2)
      // Change this to your computer's local IP when running on physical device
      return 'http://192.168.100.2:4000/api';
    }
    return 'http://localhost:4000/api';
  }

  String baseUrl;
  String? authToken;
  StudentUser? currentUser;
  StreamSubscription<String>? _pushTokenSubscription;
  StreamSubscription<RemoteMessage>? _foregroundPushSubscription;
  String? _registeredPushToken;
  final StreamController<RemoteMessage> _foregroundPushController =
      StreamController<RemoteMessage>.broadcast();
  final StreamController<Map<String, dynamic>> _realtimeEventsController =
      StreamController<Map<String, dynamic>>.broadcast();
  WebSocketChannel? _wsChannel;
  StreamSubscription<dynamic>? _wsSubscription;
  Timer? _wsReconnectTimer;
  bool _wsShouldConnect = false;
  int _wsRetryAttempt = 0;

  Stream<RemoteMessage> get foregroundPushMessages =>
      _foregroundPushController.stream;

  Stream<Map<String, dynamic>> get realtimeEvents =>
      _realtimeEventsController.stream;

  Uri? _buildRealtimeWebSocketUri(String token) {
    final encodedToken = Uri.encodeQueryComponent(token);
    if (kIsWeb && !baseUrl.startsWith('http')) {
      final origin = Uri.base;
      final scheme = origin.scheme == 'https' ? 'wss' : 'ws';
      final normalizedPrefix = baseUrl.endsWith('/')
          ? baseUrl.substring(0, baseUrl.length - 1)
          : baseUrl;
      return Uri.parse(
        '$scheme://${origin.authority}$normalizedPrefix/v1/ws?token=$encodedToken',
      );
    }
    final parsed = Uri.tryParse(baseUrl);
    if (parsed == null || parsed.host.isEmpty) return null;
    final wsScheme = parsed.scheme == 'https' ? 'wss' : 'ws';
    final normalizedPath = parsed.path.endsWith('/')
        ? parsed.path.substring(0, parsed.path.length - 1)
        : parsed.path;
    return parsed.replace(
      scheme: wsScheme,
      path: '$normalizedPath/v1/ws',
      query: 'token=$encodedToken',
    );
  }

  void ensureRealtimeConnected() {
    final token = authToken;
    if (token == null || token.isEmpty) return;
    _wsShouldConnect = true;
    if (_wsChannel != null) return;
    _openRealtimeSocket();
  }

  void _openRealtimeSocket() {
    if (!_wsShouldConnect) return;
    final token = authToken;
    if (token == null || token.isEmpty) return;
    final uri = _buildRealtimeWebSocketUri(token);
    if (uri == null) return;

    _wsReconnectTimer?.cancel();
    try {
      final channel = WebSocketChannel.connect(uri);
      _wsChannel = channel;
      _wsSubscription = channel.stream.listen(
        (raw) {
          _wsRetryAttempt = 0;
          try {
            final decoded = jsonDecode(raw.toString());
            if (decoded is Map<String, dynamic> &&
                !_realtimeEventsController.isClosed) {
              _realtimeEventsController.add(decoded);
            }
          } catch (_) {}
        },
        onError: (_) => _scheduleRealtimeReconnect(),
        onDone: () => _scheduleRealtimeReconnect(),
        cancelOnError: true,
      );
    } catch (_) {
      _scheduleRealtimeReconnect();
    }
  }

  void _scheduleRealtimeReconnect() {
    _wsSubscription?.cancel();
    _wsSubscription = null;
    _wsChannel = null;
    if (!_wsShouldConnect || authToken == null) return;
    _wsRetryAttempt = (_wsRetryAttempt + 1).clamp(1, 4);
    final delaySeconds = _wsRetryAttempt * 2;
    _wsReconnectTimer?.cancel();
    _wsReconnectTimer = Timer(Duration(seconds: delaySeconds), () {
      _openRealtimeSocket();
    });
  }

  void disconnectRealtime() {
    _wsShouldConnect = false;
    _wsRetryAttempt = 0;
    _wsReconnectTimer?.cancel();
    _wsReconnectTimer = null;
    _wsSubscription?.cancel();
    _wsSubscription = null;
    final ch = _wsChannel;
    _wsChannel = null;
    if (ch != null) {
      try {
        unawaited(ch.sink.close());
      } catch (_) {}
    }
  }

  void setToken(String? token) {
    authToken = token;
    if (token == null) {
      currentUser = null;
      disconnectRealtime();
    }
  }

  Future<void> _persistSession() async {
    final token = authToken;
    final user = currentUser;
    if (token == null || user == null) {
      await _clearPersistedSession();
      return;
    }
    final encodedUser = jsonEncode(user.toJson());
    if (kIsWeb) {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_sessionTokenKey, token);
      await prefs.setString(_sessionUserKey, encodedUser);
      return;
    }
    await _secureStorage.write(key: _sessionTokenKey, value: token);
    await _secureStorage.write(key: _sessionUserKey, value: encodedUser);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_sessionTokenKey, token);
      await prefs.setString(_sessionUserKey, encodedUser);
    } catch (_) {}
  }

  Future<void> _clearPersistedSession() async {
    if (!kIsWeb) {
      try {
        await _secureStorage.delete(key: _sessionTokenKey);
        await _secureStorage.delete(key: _sessionUserKey);
      } catch (_) {}
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_sessionTokenKey);
      await prefs.remove(_sessionUserKey);
    } catch (_) {}
  }

  Future<({String? token, String? rawUser})> _readStoredSessionStrings() async {
    String? token;
    String? rawUser;
    if (kIsWeb) {
      final prefs = await SharedPreferences.getInstance();
      token = prefs.getString(_sessionTokenKey);
      rawUser = prefs.getString(_sessionUserKey);
    } else {
      try {
        token = await _secureStorage.read(key: _sessionTokenKey);
        rawUser = await _secureStorage.read(key: _sessionUserKey);
      } catch (_) {}
      if (token == null || rawUser == null) {
        try {
          final prefs = await SharedPreferences.getInstance();
          token ??= prefs.getString(_sessionTokenKey);
          rawUser ??= prefs.getString(_sessionUserKey);
        } catch (_) {}
      }
    }
    return (token: token, rawUser: rawUser);
  }

  /// Fast local-only session hydration for instant startup without blocking
  /// on network requests or showing the launch splash over an active session.
  Future<StudentUser?> peekStoredSession() async {
    final stored = await _readStoredSessionStrings();
    if (stored.token == null || stored.rawUser == null) {
      return null;
    }
    try {
      final decodedUser = jsonDecode(stored.rawUser!);
      if (decodedUser is! Map<String, dynamic>) {
        return null;
      }
      setToken(stored.token);
      currentUser = StudentUser.fromJson(decodedUser);
      return currentUser;
    } catch (_) {
      return null;
    }
  }

  Future<StudentUser?> restoreSession() async {
    final stored = await _readStoredSessionStrings();
    final token = stored.token;
    final rawUser = stored.rawUser;
    if (token == null || rawUser == null) {
      await _clearPersistedSession();
      return null;
    }

    final decodedUser = jsonDecode(rawUser);
    if (decodedUser is! Map<String, dynamic>) {
      await _clearPersistedSession();
      throw const FormatException('Stored student session is invalid.');
    }

    setToken(token);
    currentUser = StudentUser.fromJson(decodedUser);
    try {
      final biometricStatus = await getBiometricStatus();
      final user = currentUser!;
      currentUser = StudentUser(
        id: user.id,
        indexNumber: user.indexNumber,
        fullName: user.fullName,
        email: user.email,
        department: user.department,
        departmentActive: user.departmentActive,
        phone: user.phone,
        faceEnrolled: biometricStatus['faceEnrolled'] == true,
        biometricConsentActive: biometricStatus['consentActive'] == true,
        boundDeviceId: user.boundDeviceId,
      );
      await _persistSession();
    } on ApiAuthenticationException {
      setToken(null);
      await _clearPersistedSession();
      return null;
    } on http.ClientException {
      // Keep the locally stored session so it can be retried when connectivity returns.
    } on TimeoutException {
      // Keep the locally stored session so it can be retried when connectivity returns.
    }

    await _configurePushNotifications();
    return currentUser;
  }

  Future<void> logout() async {
    await _unregisterPushToken();
    await _pushTokenSubscription?.cancel();
    _pushTokenSubscription = null;
    await _foregroundPushSubscription?.cancel();
    _foregroundPushSubscription = null;
    try {
      final res = await http.post(
        Uri.parse('$baseUrl/v1/auth/student/logout'),
        headers: _headers,
      );
      if (res.statusCode >= 400 && res.statusCode != 401) {
        final data = jsonDecode(res.body);
        throw Exception(data['error'] ?? 'Could not revoke student session.');
      }
    } finally {
      setToken(null);
      await _clearPersistedSession();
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
    required String department,
    String? phone,
  }) async {
    late final http.Response res;
    try {
      res = await http
          .post(
            Uri.parse('$baseUrl/v1/auth/student/register/start'),
            headers: _headers,
            body: jsonEncode({
              'fullName': fullName,
              'indexNumber': indexNumber,
              'email': email,
              'department': department,
              if (phone != null) 'phone': phone,
            }),
          )
          .timeout(const Duration(seconds: 25));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the campus server: ${e.message}');
    } on TimeoutException {
      throw const ApiNetworkException(
          'The campus server took too long to respond. Please try again.');
    }
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not start registration.');
    }
    return data;
  }

  Future<List<String>> getStudentDepartments() async {
    late http.Response res;
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        res = await http
            .get(
              Uri.parse('$baseUrl/v1/auth/student/departments'),
              headers: _headers,
            )
            .timeout(const Duration(seconds: 12));
        break;
      } on http.ClientException catch (e) {
        if (attempt == 1) {
          throw ApiNetworkException(
              'Could not reach the campus server: ${e.message}');
        }
      } on TimeoutException {
        if (attempt == 1) {
          throw const ApiNetworkException(
              'The campus server is taking longer than expected. Tap Try Again.');
        }
      }
    }
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not load active departments.');
    }
    final items = data['items'];
    if (items is! List) {
      throw Exception('The department list response is invalid.');
    }
    return items.whereType<String>().toList();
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
    late final http.Response res;
    try {
      res = await http
          .post(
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
          )
          .timeout(const Duration(seconds: 25));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the campus server: ${e.message}');
    } on TimeoutException {
      throw const ApiNetworkException(
          'Account verification timed out. Check your connection and try again.');
    }
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Registration verification failed.');
    }
    setToken(data['token']);
    currentUser = StudentUser.fromJson(data['user']);
    await _persistSession();
    await _configurePushNotifications();
    return currentUser!;
  }

  /// S3: Register Face Portrait (PDF §6 API Design)
  Future<Map<String, dynamic>> registerFacePortrait({
    required String photoBase64,
  }) async {
    late final http.Response res;
    try {
      res = await http
          .post(
            Uri.parse('$baseUrl/v1/me/face/register'),
            headers: _headers,
            body: jsonEncode({
              'photo_base64': photoBase64,
            }),
          )
          .timeout(const Duration(seconds: 30));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the attendance service: ${e.message}');
    } on TimeoutException {
      throw const ApiNetworkException(
          'Face enrollment timed out. Check your internet connection and try again.');
    }
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not register face portrait.');
    }
    final user = currentUser;
    if (user != null) {
      currentUser = StudentUser(
        id: user.id,
        indexNumber: user.indexNumber,
        fullName: user.fullName,
        email: user.email,
        department: user.department,
        departmentActive: user.departmentActive,
        phone: user.phone,
        faceEnrolled: data['faceEnrolled'] == true,
        biometricConsentActive: user.biometricConsentActive,
        boundDeviceId: user.boundDeviceId,
      );
    }
    return data;
  }

  Future<Map<String, dynamic>> revokeBiometricConsent() async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/me/biometric/consent/revoke'),
      headers: _headers,
      body: jsonEncode({}),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not revoke biometric consent.');
    }
    return data;
  }

  Future<Map<String, dynamic>> getBiometricStatus() async {
    final res = await http
        .get(
          Uri.parse('$baseUrl/v1/me/biometric/status'),
          headers: _headers,
        )
        .timeout(const Duration(seconds: 8));
    final data = jsonDecode(res.body);
    if (res.statusCode == 401) {
      throw const ApiAuthenticationException();
    }
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not load biometric status.');
    }
    return data;
  }

  Future<Map<String, dynamic>> grantBiometricConsent() async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/me/biometric/consent'),
      headers: _headers,
      body: jsonEncode({'consentGiven': true}),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not record biometric consent.');
    }
    return data;
  }

  /// S1: Login
  Future<StudentUser> login({
    required String indexOrEmail,
    required String password,
    bool rememberMe = true,
  }) async {
    late final http.Response res;
    try {
      res = await http
          .post(
            Uri.parse('$baseUrl/v1/auth/student/login'),
            headers: _headers,
            body: jsonEncode({
              'indexOrEmail': indexOrEmail,
              'password': password,
              'rememberMe': rememberMe,
            }),
          )
          .timeout(const Duration(seconds: 25));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the campus server: ${e.message}');
    } on TimeoutException {
      throw const ApiNetworkException(
          'Sign-in timed out. Check your internet connection and try again.');
    }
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
      department: data['user']['department'],
      departmentActive: data['user']['departmentActive'] == true,
      phone: data['user']['phone'],
      faceEnrolled: data['user']['faceEnrolled'] == true,
      biometricConsentActive: data['user']['consentActive'] == true,
      boundDeviceId: data['user']['boundDeviceId'],
    );
    if (rememberMe) {
      await _persistSession();
      if (!kIsWeb) {
        try {
          await _secureStorage.write(
              key: _biometricIndexKey, value: currentUser!.indexNumber);
          await _secureStorage.write(
              key: _biometricPasswordKey, value: password);
        } catch (_) {}
      }
    } else {
      await _clearPersistedSession();
      if (!kIsWeb) {
        try {
          await _secureStorage.delete(key: _biometricIndexKey);
          await _secureStorage.delete(key: _biometricPasswordKey);
        } catch (_) {}
      }
    }
    await _configurePushNotifications();
    return currentUser!;
  }

  Future<({String indexNumber, String password})?>
      getSavedBiometricCredentials() async {
    if (kIsWeb) return null;
    try {
      final index = await _secureStorage.read(key: _biometricIndexKey);
      final password = await _secureStorage.read(key: _biometricPasswordKey);
      if (index != null &&
          index.trim().isNotEmpty &&
          password != null &&
          password.isNotEmpty) {
        return (indexNumber: index.trim(), password: password);
      }
    } catch (_) {}
    return null;
  }

  Future<bool> hasSavedBiometricCredentials() async =>
      (await getSavedBiometricCredentials()) != null;

  Future<String> saveStudentPhone({required String phone}) async {
    final res = await http.put(
      Uri.parse('$baseUrl/v1/me/phone'),
      headers: _headers,
      body: jsonEncode({'phone': phone}),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not save your phone number.');
    }

    final savedPhone = data['phone'] as String? ?? phone;
    final user = currentUser;
    if (user != null) {
      currentUser = StudentUser(
        id: user.id,
        indexNumber: user.indexNumber,
        fullName: user.fullName,
        email: user.email,
        department: user.department,
        departmentActive: user.departmentActive,
        phone: savedPhone,
        faceEnrolled: user.faceEnrolled,
        biometricConsentActive: user.biometricConsentActive,
        boundDeviceId: user.boundDeviceId,
      );
    }
    return savedPhone;
  }

  Future<String> saveStudentDepartment({required String department}) async {
    final res = await http.put(
      Uri.parse('$baseUrl/v1/me/department'),
      headers: _headers,
      body: jsonEncode({'department': department}),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not save your department.');
    }

    final savedDepartment = data['department'] as String? ?? department;
    final user = currentUser;
    if (user != null) {
      currentUser = StudentUser(
        id: user.id,
        indexNumber: user.indexNumber,
        fullName: user.fullName,
        email: user.email,
        department: savedDepartment,
        departmentActive: true,
        phone: user.phone,
        faceEnrolled: user.faceEnrolled,
        biometricConsentActive: user.biometricConsentActive,
        boundDeviceId: user.boundDeviceId,
      );
    }
    return savedDepartment;
  }

  Future<void> _configurePushNotifications() async {
    if (kIsWeb ||
        (defaultTargetPlatform != TargetPlatform.android &&
            defaultTargetPlatform != TargetPlatform.iOS)) {
      return;
    }

    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp(options: _firebaseOptions());
      }

      final messaging = FirebaseMessaging.instance;
      final permission = await messaging.requestPermission();
      if (permission.authorizationStatus != AuthorizationStatus.authorized &&
          permission.authorizationStatus != AuthorizationStatus.provisional) {
        return;
      }

      _foregroundPushSubscription ??= FirebaseMessaging.onMessage.listen(
        _foregroundPushController.add,
        onError: (Object error) {
          debugPrint('Foreground Firebase message listener failed: $error');
        },
      );
      _pushTokenSubscription ??= messaging.onRegistered.listen(
        (updatedToken) {
          unawaited(
            _registerPushToken(updatedToken).catchError((Object error) {
              debugPrint('Could not register refreshed Firebase token: $error');
            }),
          );
        },
        onError: (Object error) {
          debugPrint('Firebase token refresh listener failed: $error');
        },
      );
      await messaging.register();
    } catch (error) {
      debugPrint(
        'Push notifications are unavailable. Configure Firebase for the student app: $error',
      );
    }
  }

  FirebaseOptions _firebaseOptions() {
    const apiKey = String.fromEnvironment('FIREBASE_API_KEY');
    const senderId = String.fromEnvironment('FIREBASE_MESSAGING_SENDER_ID');
    const projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');
    const androidAppId = String.fromEnvironment('FIREBASE_ANDROID_APP_ID');
    const iosAppId = String.fromEnvironment('FIREBASE_IOS_APP_ID');
    const iosBundleId = String.fromEnvironment('FIREBASE_IOS_BUNDLE_ID');
    final appId =
        defaultTargetPlatform == TargetPlatform.iOS ? iosAppId : androidAppId;

    if (apiKey.isEmpty ||
        senderId.isEmpty ||
        projectId.isEmpty ||
        appId.isEmpty) {
      throw StateError(
        'Firebase project values are missing from the student app build.',
      );
    }

    return FirebaseOptions(
      apiKey: apiKey,
      appId: appId,
      messagingSenderId: senderId,
      projectId: projectId,
      iosBundleId:
          defaultTargetPlatform == TargetPlatform.iOS ? iosBundleId : null,
    );
  }

  Future<void> _registerPushToken(String token) async {
    if (authToken == null) return;
    final previousToken = _registeredPushToken;
    if (previousToken != null && previousToken != token) {
      await _removePushToken(previousToken);
    }

    final platform =
        defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';
    final response = await http.put(
      Uri.parse('$baseUrl/v1/me/push-token'),
      headers: _headers,
      body: jsonEncode({'token': token, 'platform': platform}),
    );
    if (response.statusCode >= 400) {
      throw Exception('Push token registration failed: ${response.body}');
    }
    _registeredPushToken = token;
  }

  Future<void> _unregisterPushToken() async {
    if (authToken == null || Firebase.apps.isEmpty) return;

    try {
      final token = _registeredPushToken;
      if (token == null) return;
      await _removePushToken(token);
      await FirebaseMessaging.instance.unregister();
      _registeredPushToken = null;
    } catch (error) {
      debugPrint('Could not unregister Firebase token during logout: $error');
    }
  }

  Future<void> _removePushToken(String token) async {
    final response = await http.delete(
      Uri.parse('$baseUrl/v1/me/push-token'),
      headers: _headers,
      body: jsonEncode({'token': token}),
    );
    if (response.statusCode >= 400) {
      throw Exception('Push token removal failed: ${response.body}');
    }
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
  Future<Map<String, dynamic>> getMyClassesSummary() async {
    late final http.Response res;
    try {
      res = await http
          .get(
            Uri.parse('$baseUrl/v1/me/classes'),
            headers: _headers,
          )
          .timeout(const Duration(seconds: 20));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the campus server: ${e.message}');
    } on TimeoutException {
      throw const ApiNetworkException(
          'The campus server did not respond in time.');
    }
    if (res.statusCode == 401) {
      throw const ApiAuthenticationException();
    }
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
      'currentSemester': (data['currentSemester'] ?? '') as String,
      'currentAcademicYear': (data['currentAcademicYear'] ?? '') as String,
      'studentDepartment': (data['studentDepartment'] ?? '') as String,
      'pendingPhotoRequestsCount':
          (data['pendingPhotoRequestsCount'] ?? 0) as int,
      'pendingPhotoRequests': rawRequests
          .map((request) =>
              PendingPhotoRequest.fromJson(Map<String, dynamic>.from(request)))
          .toList(),
    };
  }

  Future<List<Map<String, dynamic>>> getInstitutionalAnnouncements() async {
    late final http.Response res;
    try {
      res = await http
          .get(
            Uri.parse('$baseUrl/v1/me/announcements'),
            headers: _headers,
          )
          .timeout(const Duration(seconds: 20));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the campus server: ${e.message}');
    } on TimeoutException {
      throw const ApiNetworkException(
          'Announcements took too long to load.');
    }
    if (res.statusCode == 401) {
      throw const ApiAuthenticationException();
    }
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not load announcements.');
    }
    return (data as List)
        .map((item) => Map<String, dynamic>.from(item as Map))
        .toList();
  }

  Future<String> requestPasswordReset(String indexOrEmail) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/auth/student/password-reset/start'),
      headers: _headers,
      body: jsonEncode({'indexOrEmail': indexOrEmail}),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not request a password reset.');
    }
    return data['challengeId'] as String;
  }

  Future<void> completePasswordReset({
    required String challengeId,
    required String code,
    required String newPassword,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/auth/student/password-reset/complete'),
      headers: _headers,
      body: jsonEncode({
        'challengeId': challengeId,
        'code': code,
        'newPassword': newPassword,
      }),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not reset the password.');
    }
  }

  /// S4: Get Enrolled Classes
  Future<List<EnrolledClass>> getMyClasses() async {
    final summary = await getMyClassesSummary();
    return summary['classes'] as List<EnrolledClass>;
  }

  /// S5: Approve or Decline Photo Release Request
  Future<Map<String, dynamic>> decidePhotoRelease({
    required bool approved,
    String? rosterStudentId,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/me/photo-release/decision'),
      headers: _headers,
      body: jsonEncode({
        'approved': approved,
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
  Future<Map<String, dynamic>> requestPhotoRecapture() async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/me/recapture/request'),
      headers: _headers,
      body: jsonEncode({}),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not submit re-capture request.');
    }
    return data;
  }

  /// S11: Request Device Re-bind
  Future<Map<String, dynamic>> requestDeviceRebind() async {
    final res = await http.post(
      Uri.parse('$baseUrl/v1/me/device/rebind-request'),
      headers: _headers,
      body: jsonEncode({}),
    );
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not submit re-bind request.');
    }
    return data;
  }

  /// S6 & S7: Start Check-In (Validate Code, Pre-Check Geofence, Receive Nonce + Liveness Prompt)
  Future<CheckinChallenge> startCheckin({
    String? code,
    String? qrPayload,
    String? deviceId,
    double? latitude,
    double? longitude,
    double? accuracyM,
    bool mockLocation = false,
  }) async {
    if ((code == null) == (qrPayload == null)) {
      throw ArgumentError(
          'Provide either a session code or a student-app QR payload.');
    }
    late final http.Response res;
    try {
      res = await http
          .post(
            Uri.parse('$baseUrl/v1/checkin/start'),
            headers: _headers,
            body: jsonEncode({
              if (code != null) 'code': code,
              if (qrPayload != null) 'qrPayload': qrPayload,
              if (deviceId != null) 'deviceId': deviceId,
              if (latitude != null) 'latitude': latitude,
              if (longitude != null) 'longitude': longitude,
              if (accuracyM != null) 'accuracy_m': accuracyM,
              if (mockLocation) 'mock_location': mockLocation,
            }),
          )
          .timeout(const Duration(seconds: 20));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the attendance service: ${e.message}');
    } on TimeoutException {
      throw const ApiNetworkException(
          'The attendance service did not respond in time.');
    }
    if (res.statusCode == 401) {
      throw const ApiAuthenticationException();
    }
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      final err = data['error'];
      if (err is Map) {
        throw ApiActionException(
          code: (err['code'] ?? 'CHECKIN_START_FAILED').toString(),
          message: (err['message'] ?? 'Check-in failed').toString(),
          retryable: err['retryable'] != false,
        );
      }
      throw Exception(err.toString());
    }
    return CheckinChallenge.fromJson(data);
  }

  /// S7 & S8: Submit Check-In
  Future<CheckinResult> submitCheckin({
    required String challengeId,
    required String nonce,
    double? latitude,
    double? longitude,
    double? accuracyM,
    bool mockLocation = false,
    bool livenessCompleted = true,
    String? photoKey,
    String? photoBase64,
    List<String>? photoFramesBase64,
  }) async {
    late final http.Response res;
    try {
      res = await http
          .post(
            Uri.parse('$baseUrl/v1/checkin/submit'),
            headers: _headers,
            body: jsonEncode({
              'challenge_id': challengeId,
              'nonce': nonce,
              'latitude': latitude,
              'longitude': longitude,
              'accuracy_m': accuracyM,
              'mock_location': mockLocation,
              'liveness_completed': livenessCompleted,
              'photoKey': photoKey ?? 'yaw-checkin-wide',
              if (photoBase64 != null) 'photo_base64': photoBase64,
              if (photoFramesBase64 != null)
                'photo_frames_base64': photoFramesBase64,
            }),
          )
          .timeout(const Duration(seconds: 30));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the attendance service: ${e.message}');
    } on TimeoutException {
      throw const ApiNetworkException(
          'The attendance service did not respond in time.');
    }
    if (res.statusCode == 401) {
      throw const ApiAuthenticationException();
    }
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      final err = data['error'];
      if (err is Map) {
        throw ApiActionException(
          code: (err['code'] ?? 'CHECKIN_REJECTED').toString(),
          message: (err['message'] ?? 'Submission rejected').toString(),
          retryable: err['retryable'] != false,
        );
      }
      throw Exception(err.toString());
    }
    return CheckinResult.fromJson(data);
  }

  /// S9: Attendance History
  Future<Map<String, dynamic>> getAttendanceHistory() async {
    late final http.Response res;
    try {
      res = await http
          .get(
            Uri.parse('$baseUrl/v1/me/attendance'),
            headers: _headers,
          )
          .timeout(const Duration(seconds: 20));
    } on http.ClientException catch (e) {
      throw ApiNetworkException(
          'Could not reach the campus server: ${e.message}');
    } on TimeoutException {
      throw const ApiNetworkException(
          'Attendance history did not load in time.');
    }
    if (res.statusCode == 401) {
      throw const ApiAuthenticationException();
    }
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not fetch history.');
    }
    return data;
  }

  Future<Map<String, dynamic>> getLatestAppVersion() async {
    final res = await http
        .get(
          Uri.parse('$baseUrl/v1/app/version'),
          headers: _headers,
        )
        .timeout(const Duration(seconds: 8));
    final data = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(data['error'] ?? 'Could not check for updates.');
    }
    return Map<String, dynamic>.from(data as Map);
  }
}

class ApiActionException implements Exception {
  final String code;
  final String message;
  final bool retryable;

  const ApiActionException({
    required this.code,
    required this.message,
    this.retryable = true,
  });

  @override
  String toString() => message;
}

class ApiAuthenticationException implements Exception {
  const ApiAuthenticationException();
}

class ApiNetworkException implements Exception {
  final String message;

  const ApiNetworkException(this.message);

  @override
  String toString() => message;
}
