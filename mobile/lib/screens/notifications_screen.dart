import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../theme/app_design.dart';

class NotificationsScreen extends StatelessWidget {
  final List<Map<String, dynamic>> announcements;
  final String? announcementError;
  final List<PendingPhotoRequest> pendingPhotoRequests;
  final ValueChanged<PendingPhotoRequest> onPhotoRequestTap;

  const NotificationsScreen({
    super.key,
    required this.announcements,
    required this.announcementError,
    required this.pendingPhotoRequests,
    required this.onPhotoRequestTap,
  });

  @override
  Widget build(BuildContext context) {
    final hasNotifications =
        announcements.isNotEmpty || pendingPhotoRequests.isNotEmpty;
    return Scaffold(
      backgroundColor: kAppBg,
      appBar: AppBar(
        backgroundColor: kAppBg,
        title: const Text('Notifications'),
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (announcementError != null)
            Text(
              'Announcements could not load: $announcementError',
              style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 13),
            ),
          for (final request in pendingPhotoRequests)
            Card(
              color: kAppCardWhite,
              child: ListTile(
                leading: const Icon(Icons.photo_camera_back_outlined),
                title: Text('Photo update requested · ${request.courseCode}'),
                subtitle: Text(
                  '${request.lecturerName} requested an updated registration photo.',
                ),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => onPhotoRequestTap(request),
              ),
            ),
          for (final announcement in announcements)
            Card(
              color: kAppCardWhite,
              child: ListTile(
                leading: const Icon(Icons.campaign_outlined),
                title:
                    Text(announcement['title']?.toString() ?? 'Announcement'),
                subtitle: Text(announcement['message']?.toString() ?? ''),
                isThreeLine: true,
                trailing: Text(
                  _formatDate(announcement['sentAt']?.toString()),
                  style: const TextStyle(
                    color: kAppTextMuted,
                    fontSize: 11,
                  ),
                ),
              ),
            ),
          if (!hasNotifications && announcementError == null)
            const Padding(
              padding: EdgeInsets.only(top: 80),
              child: Column(
                children: [
                  Icon(Icons.notifications_none_rounded,
                      size: 44, color: kAppTextMuted),
                  SizedBox(height: 12),
                  Text(
                    'You’re all caught up',
                    style: TextStyle(
                      color: kAppTextDark,
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  SizedBox(height: 6),
                  Text(
                    'Class announcements and requests will appear here.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: kAppTextMuted, fontSize: 13),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  String _formatDate(String? value) {
    final date = DateTime.tryParse(value ?? '');
    if (date == null) return '';
    final local = date.toLocal();
    return '${local.day}/${local.month}/${local.year}';
  }
}
