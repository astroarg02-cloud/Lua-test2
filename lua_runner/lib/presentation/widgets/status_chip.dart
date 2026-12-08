import 'package:material_ui/material_ui.dart';
import '../../domain/entities/privilege_status.dart';

class StatusChip extends StatelessWidget {
  final ActivePrivilege privilege;
  final bool isScriptRunning;
  final VoidCallback? onTap;

  const StatusChip({
    super.key,
    required this.privilege,
    required this.isScriptRunning,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final (Color color, String label) = switch ((isScriptRunning, privilege)) {
      (true, _) => (const Color(0xFF007AFF), 'Script corriendo'),
      (false, ActivePrivilege.root) => (const Color(0xFF34C759), 'Root activo'),
      (false, ActivePrivilege.shizuku) => (const Color(0xFFFF9500), 'Shizuku conectado'),
      (false, ActivePrivilege.none) => (const Color(0xFF8E8E93), 'Sin privilegios'),
    };

    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeOutCubic,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: color.withValues(alpha: 0.45), width: 0.8),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 8,
              height: 8,
              decoration: BoxDecoration(
                color: color,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 7),
            Text(
              label,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: color,
                letterSpacing: -0.1,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
