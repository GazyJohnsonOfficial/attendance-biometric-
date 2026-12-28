// Biometric Class Attendance System - Student Models (PDF Specification v1.1)

class StudentUser {
  final String id;
  final String indexNumber;
  final String fullName;
  final String email;
  final String? department;
  final bool departmentActive;
  final String? phone;
  final bool faceEnrolled;
  final bool biometricConsentActive;
  final String? boundDeviceId;

  StudentUser({
    required this.id,
    required this.indexNumber,
    required this.fullName,
    required this.email,
    this.department,
    this.departmentActive = false,
    this.phone,
    this.faceEnrolled = true,
    this.biometricConsentActive = false,
    this.boundDeviceId,
  });

  factory StudentUser.fromJson(Map<String, dynamic> json) {
    return StudentUser(
      id: json['id'] ?? '',
      indexNumber: json['indexNumber'] ?? '',
      fullName: json['fullName'] ?? '',
      email: json['email'] ?? '',
      department: json['department'],
      departmentActive: json['departmentActive'] == true ||
          (json['department'] is String &&
              (json['department'] as String).trim().isNotEmpty &&
              json['departmentActive'] == null),
      phone: json['phone'],
      faceEnrolled: json['faceEnrolled'] ?? false,
      biometricConsentActive: json['consentActive'] ?? false,
      boundDeviceId: json['boundDeviceId'],
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'indexNumber': indexNumber,
        'fullName': fullName,
        'email': email,
        'department': department,
        'departmentActive': departmentActive,
        'phone': phone,
        'faceEnrolled': faceEnrolled,
        'consentActive': biometricConsentActive,
        'boundDeviceId': boundDeviceId,
      };
}

class ActiveSessionInfo {
  final String id;
  final String topic;
  final String venue;
  final String status;
  final String codeMode;
  final DateTime closesAt;

  ActiveSessionInfo({
    required this.id,
    required this.topic,
    required this.venue,
    required this.status,
    required this.codeMode,
    required this.closesAt,
  });

  factory ActiveSessionInfo.fromJson(Map<String, dynamic> json) {
    return ActiveSessionInfo(
      id: json['id'] ?? '',
      topic: json['topic'] ?? '',
      venue: json['venue'] ?? '',
      status: json['status'] ?? 'open',
      codeMode: json['codeMode'] ?? 'rotating',
      closesAt: DateTime.tryParse(json['closesAt'] ?? '') ?? DateTime.now(),
    );
  }
}

class ScheduledSessionInfo {
  final String id;
  final String topic;
  final String venue;
  final String status;
  final DateTime startsAt;
  final DateTime? endsAt;
  final DateTime? cancelledAt;
  final String? cancelReason;

  ScheduledSessionInfo({
    required this.id,
    required this.topic,
    required this.venue,
    this.status = 'scheduled',
    required this.startsAt,
    this.endsAt,
    this.cancelledAt,
    this.cancelReason,
  });

  bool get isCancelled => status == 'cancelled';
  bool get isOpen => status == 'open';

  factory ScheduledSessionInfo.fromJson(Map<String, dynamic> json) {
    return ScheduledSessionInfo(
      id: json['id'] ?? '',
      topic: json['topic'] ?? '',
      venue: json['venue'] ?? '',
      status: json['status'] ?? 'scheduled',
      startsAt: DateTime.tryParse(json['startsAt'] ?? '') ?? DateTime.now(),
      endsAt: json['endsAt'] != null ? DateTime.tryParse(json['endsAt'].toString()) : null,
      cancelledAt: json['cancelledAt'] != null
          ? DateTime.tryParse(json['cancelledAt'].toString())
          : null,
      cancelReason: json['cancelReason']?.toString(),
    );
  }
}

class PendingPhotoRequest {
  final String id;
  final String classId;
  final String courseCode;
  final String courseTitle;
  final String lecturerName;
  final String rosterEmail;
  final String studentIndex;

  PendingPhotoRequest({
    required this.id,
    required this.classId,
    required this.courseCode,
    required this.courseTitle,
    required this.lecturerName,
    required this.rosterEmail,
    required this.studentIndex,
  });

  factory PendingPhotoRequest.fromJson(Map<String, dynamic> json) {
    return PendingPhotoRequest(
      id: json['id'] ?? '',
      classId: json['classId'] ?? '',
      courseCode: json['courseCode'] ?? '',
      courseTitle: json['courseTitle'] ?? '',
      lecturerName: json['lecturerName'] ?? '',
      rosterEmail: json['rosterEmail'] ?? '',
      studentIndex: json['studentIndex'] ?? '',
    );
  }
}

class EnrolledClass {
  final String id;
  final String courseCode;
  final String courseTitle;
  final String department;
  final String programme;
  final int level;
  final String semester;
  final String academicYear;
  final String lecturerName;
  final ActiveSessionInfo? activeSession;
  final ScheduledSessionInfo? scheduledSession;
  final List<ScheduledSessionInfo> upcomingSessions;

  EnrolledClass({
    required this.id,
    required this.courseCode,
    required this.courseTitle,
    required this.department,
    required this.programme,
    required this.level,
    required this.semester,
    this.academicYear = '',
    this.lecturerName = '',
    this.activeSession,
    this.scheduledSession,
    this.upcomingSessions = const [],
  });

  factory EnrolledClass.fromJson(Map<String, dynamic> json) {
    final parsedScheduled = json['scheduledSession'] != null
        ? ScheduledSessionInfo.fromJson(json['scheduledSession'])
        : null;
    final rawUpcoming = json['upcomingSessions'];
    final parsedUpcoming = rawUpcoming is List
        ? rawUpcoming
            .whereType<Map<String, dynamic>>()
            .map(ScheduledSessionInfo.fromJson)
            .toList()
        : parsedScheduled != null
            ? <ScheduledSessionInfo>[parsedScheduled]
            : const <ScheduledSessionInfo>[];
    return EnrolledClass(
      id: json['id'] ?? '',
      courseCode: json['courseCode'] ?? '',
      courseTitle: json['courseTitle'] ?? '',
      department: json['department'] ?? '',
      programme: json['programme'] ?? '',
      level: json['level'] ?? 300,
      semester: json['semester'] ?? 'Semester 1',
      academicYear: json['academicYear'] ?? '',
      lecturerName: json['lecturerName'] ?? '',
      activeSession: json['activeSession'] != null
          ? ActiveSessionInfo.fromJson(json['activeSession'])
          : null,
      scheduledSession: parsedScheduled,
      upcomingSessions: parsedUpcoming,
    );
  }
}

class CheckinChallenge {
  final String challengeId;
  final String nonce;
  final String livenessPrompt; // e.g. "turn_head"
  final int expiresInSeconds;
  final String courseCode;
  final String courseTitle;
  final String venue;
  final String lecturer;
  final String sessionId;

  CheckinChallenge({
    required this.challengeId,
    required this.nonce,
    required this.livenessPrompt,
    required this.expiresInSeconds,
    required this.courseCode,
    required this.courseTitle,
    required this.venue,
    required this.lecturer,
    required this.sessionId,
  });

  factory CheckinChallenge.fromJson(Map<String, dynamic> json) {
    final classMap = json['class'] as Map<String, dynamic>? ?? {};
    return CheckinChallenge(
      challengeId: json['challenge_id'] ?? '',
      nonce: json['nonce'] ?? '',
      livenessPrompt: json['liveness_prompt'] ?? 'turn_head',
      expiresInSeconds: json['expires_in'] ?? 90,
      courseCode: classMap['course'] ?? '',
      courseTitle: classMap['title'] ?? '',
      venue: classMap['venue'] ?? '',
      lecturer: classMap['lecturer'] ?? '',
      sessionId: classMap['session_id'] ?? '',
    );
  }
}

class CheckinResult {
  final String status; // 'present', 'late', or 'needs_review'
  final String message;
  final DateTime markedAt;
  final List<String> reasons;

  CheckinResult({
    required this.status,
    required this.message,
    required this.markedAt,
    this.reasons = const [],
  });

  bool get isPresent => status == 'present';
  bool get isLate => status == 'late';
  bool get needsReview => status == 'needs_review';

  factory CheckinResult.fromJson(Map<String, dynamic> json) {
    return CheckinResult(
      status: json['status'] ?? 'needs_review',
      message: json['message'] ?? '',
      markedAt: DateTime.tryParse(json['marked_at'] ?? '') ?? DateTime.now(),
      reasons: List<String>.from(json['reasons'] ?? []),
    );
  }
}

class AttendanceHistoryRecord {
  final String id;
  final String classId;
  final String courseCode;
  final String courseTitle;
  final String department;
  final String programme;
  final int level;
  final String semester;
  final String academicYear;
  final bool archived;
  final String venue;
  final String lecturerName;
  final String topic;
  final DateTime date;
  final String status; // 'present', 'late', 'needs_review', 'absent', 'excused'
  final DateTime? markedAt;

  AttendanceHistoryRecord({
    required this.id,
    this.classId = '',
    required this.courseCode,
    required this.courseTitle,
    this.department = '',
    this.programme = '',
    this.level = 300,
    this.semester = '',
    this.academicYear = '',
    this.archived = false,
    this.venue = '',
    this.lecturerName = '',
    required this.topic,
    required this.date,
    required this.status,
    this.markedAt,
  });

  factory AttendanceHistoryRecord.fromJson(Map<String, dynamic> json) {
    return AttendanceHistoryRecord(
      id: json['id'] ?? '',
      classId: json['classId'] ?? '',
      courseCode: json['courseCode'] ?? '',
      courseTitle: json['courseTitle'] ?? '',
      department: json['department'] ?? '',
      programme: json['programme'] ?? '',
      level: json['level'] is int ? json['level'] as int : int.tryParse('${json['level'] ?? 300}') ?? 300,
      semester: json['semester'] ?? '',
      academicYear: json['academicYear'] ?? '',
      archived: json['archived'] == true,
      venue: json['venue'] ?? '',
      lecturerName: json['lecturerName'] ?? '',
      topic: json['topic'] ?? '',
      date: DateTime.tryParse(json['date'] ?? '') ?? DateTime.now(),
      status: json['status'] ?? 'present',
      markedAt: DateTime.tryParse(json['markedAt'] ?? ''),
    );
  }
}

class HistoryCourseRecord {
  final String classId;
  final String courseCode;
  final String courseTitle;
  final String department;
  final String programme;
  final int level;
  final String semester;
  final String academicYear;
  final bool archived;
  final String lecturerName;
  final int totalSessions;
  final int attendedCount;
  final int presentCount;
  final int lateCount;
  final int absentCount;
  final int excusedCount;
  final int reviewCount;
  final int percentage;

  const HistoryCourseRecord({
    required this.classId,
    required this.courseCode,
    required this.courseTitle,
    this.department = '',
    this.programme = '',
    this.level = 300,
    this.semester = '',
    this.academicYear = '',
    this.archived = false,
    this.lecturerName = '',
    this.totalSessions = 0,
    this.attendedCount = 0,
    this.presentCount = 0,
    this.lateCount = 0,
    this.absentCount = 0,
    this.excusedCount = 0,
    this.reviewCount = 0,
    this.percentage = 0,
  });

  factory HistoryCourseRecord.fromJson(Map<String, dynamic> json) {
    return HistoryCourseRecord(
      classId: json['classId'] ?? '',
      courseCode: json['courseCode'] ?? '',
      courseTitle: json['courseTitle'] ?? '',
      department: json['department'] ?? '',
      programme: json['programme'] ?? '',
      level: json['level'] is int ? json['level'] as int : int.tryParse('${json['level'] ?? 300}') ?? 300,
      semester: json['semester'] ?? '',
      academicYear: json['academicYear'] ?? '',
      archived: json['archived'] == true,
      lecturerName: json['lecturerName'] ?? '',
      totalSessions: (json['totalSessions'] ?? 0) as int,
      attendedCount: (json['attendedCount'] ?? 0) as int,
      presentCount: (json['presentCount'] ?? 0) as int,
      lateCount: (json['lateCount'] ?? 0) as int,
      absentCount: (json['absentCount'] ?? 0) as int,
      excusedCount: (json['excusedCount'] ?? 0) as int,
      reviewCount: (json['reviewCount'] ?? 0) as int,
      percentage: (json['percentage'] ?? 0) as int,
    );
  }
}

class QueuedOfflineCheckin {
  final String id;
  final String courseCode;
  final String code;
  final String indexNumber;
  final DateTime timestamp;
  final double? latitude;
  final double? longitude;
  final double? accuracyM;
  bool isSyncing;

  QueuedOfflineCheckin({
    required this.id,
    required this.courseCode,
    required this.code,
    required this.indexNumber,
    required this.timestamp,
    this.latitude,
    this.longitude,
    this.accuracyM,
    this.isSyncing = false,
  });
}
