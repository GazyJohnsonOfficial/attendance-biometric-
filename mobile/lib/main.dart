import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'models/student_models.dart';
import 'services/api_service.dart';
import 'services/offline_queue_service.dart';
import 'screens/department_setup_screen.dart';
import 'screens/phone_setup_screen.dart';
import 'screens/s1_login_screen.dart';
import 'screens/s3_face_capture_screen.dart';
import 'screens/s4_my_classes_screen.dart';
import 'screens/splash_screen.dart';
import 'screens/onboarding_screen.dart';
import 'services/app_preferences.dart';
import 'widgets/app_page_route.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.dark,
    ),
  );
  await AppPreferences.load();
  final apiService = ApiService();
  final queueService = OfflineQueueService(apiService);
  StudentUser? initialUser;
  try {
    initialUser = await apiService.peekStoredSession();
  } catch (_) {}

  runApp(
    MultiProvider(
      providers: [
        Provider<ApiService>.value(value: apiService),
        ChangeNotifierProvider<OfflineQueueService>.value(value: queueService),
      ],
      child: StudentAttendanceApp(initialUser: initialUser),
    ),
  );
}

class StudentAttendanceApp extends StatelessWidget {
  final StudentUser? initialUser;

  const StudentAttendanceApp({super.key, this.initialUser});

  Widget _resolveHome(ApiService api) {
    final user = initialUser;
    if (user == null) {
      return const SplashScreen();
    }
    if (!user.departmentActive) {
      return DepartmentSetupScreen(api: api, user: user);
    }
    if (user.phone?.trim().isNotEmpty != true) {
      return PhoneSetupScreen(api: api, user: user);
    }
    if (!user.faceEnrolled && user.biometricConsentActive) {
      return S3FaceCaptureScreen(api: api, user: user);
    }
    return S4MyClassesScreen(
      api: api,
      studentIndex: user.indexNumber,
      user: user,
    );
  }

  @override
  Widget build(BuildContext context) {
    final api = Provider.of<ApiService>(context, listen: false);

    return MaterialApp(
      title: 'Rollcallgo Student',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        scaffoldBackgroundColor: const Color(0xFFF4F6FB),
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF081140),
          primary: const Color(0xFF2563EB),
          secondary: const Color(0xFF081140),
          surface: Colors.white,
        ),
        useMaterial3: true,
        textTheme: const TextTheme(
          headlineSmall: TextStyle(
            fontWeight: FontWeight.w800,
            color: Color(0xFF0B1120),
            letterSpacing: -0.5,
          ),
          titleLarge: TextStyle(
            fontWeight: FontWeight.w800,
            color: Color(0xFF0B1120),
            letterSpacing: -0.35,
          ),
          titleMedium: TextStyle(
            fontWeight: FontWeight.w700,
            color: Color(0xFF0B1120),
            letterSpacing: -0.2,
          ),
          bodyMedium: TextStyle(
            color: Color(0xFF0B1120),
            height: 1.4,
          ),
          bodySmall: TextStyle(
            color: Color(0xFF64748B),
            height: 1.35,
          ),
        ),
        appBarTheme: const AppBarTheme(
          centerTitle: false,
          elevation: 0,
        ),
        pageTransitionsTheme: PageTransitionsTheme(
          builders: {
            for (final platform in TargetPlatform.values)
              platform: const SmoothPageTransitionsBuilder(),
          },
        ),
      ),
      home: _resolveHome(api),
      routes: {
        '/onboarding': (context) => const OnboardingScreen(),
        '/login': (context) => S1LoginScreen(api: api),
      },
      builder: (context, child) => ValueListenableBuilder<double>(
        valueListenable: AppPreferences.textScale,
        builder: (context, scale, _) {
          if (!kIsWeb) {
            return MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: TextScaler.linear(scale)),
              child: child ?? const SizedBox.shrink(),
            );
          }
          return LayoutBuilder(
            builder: (context, constraints) {
              final isMobilePlatform =
                  defaultTargetPlatform == TargetPlatform.android ||
                      defaultTargetPlatform == TargetPlatform.iOS;
              if (isMobilePlatform || constraints.maxWidth <= 600) {
                return MediaQuery(
                  data: MediaQuery.of(context)
                      .copyWith(textScaler: TextScaler.linear(scale)),
                  child: child ?? const SizedBox.shrink(),
                );
              }
              const phoneWidth = 402.0;
              final phoneHeight =
                  (constraints.maxHeight - 32).clamp(640.0, 860.0);
              return Container(
                color: const Color(0xFF0F172A),
                alignment: Alignment.center,
                padding: const EdgeInsets.symmetric(vertical: 16),
                child: Container(
                  width: phoneWidth,
                  height: phoneHeight,
                  decoration: BoxDecoration(
                    color: Colors.black,
                    borderRadius: BorderRadius.circular(42),
                    border:
                        Border.all(color: const Color(0xFF334155), width: 6),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.5),
                        blurRadius: 36,
                        offset: const Offset(0, 18),
                      ),
                    ],
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      MediaQuery(
                        data: MediaQuery.of(context).copyWith(
                          size: Size(phoneWidth - 12, phoneHeight - 12),
                          padding: const EdgeInsets.only(top: 32),
                          textScaler: TextScaler.linear(scale),
                        ),
                        child: child ?? const SizedBox.shrink(),
                      ),
                      // Transparent floating iPhone status notch bar
                      Positioned(
                        top: 0,
                        left: 0,
                        right: 0,
                        height: 32,
                        child: IgnorePointer(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 20),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                const Text(
                                  '9:41',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: Color(0xFF111827),
                                    decoration: TextDecoration.none,
                                  ),
                                ),
                                Container(
                                  width: 68,
                                  height: 16,
                                  decoration: BoxDecoration(
                                    color: Colors.black,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                ),
                                const Row(
                                  children: [
                                    Icon(Icons.signal_cellular_alt_rounded,
                                        size: 14, color: Color(0xFF111827)),
                                    SizedBox(width: 4),
                                    Icon(Icons.wifi_rounded,
                                        size: 14, color: Color(0xFF111827)),
                                    SizedBox(width: 4),
                                    Icon(Icons.battery_full_rounded,
                                        size: 14, color: Color(0xFF111827)),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
