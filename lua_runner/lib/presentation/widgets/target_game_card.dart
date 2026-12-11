import 'package:material_ui/material_ui.dart';
import '../../domain/entities/game_info.dart';

class TargetGameCard extends StatelessWidget {
  final GameInfo? game;
  final String fallbackPackage;
  final VoidCallback onRefresh;

  const TargetGameCard({
    super.key,
    required this.game,
    required this.fallbackPackage,
    required this.onRefresh,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final subtle = theme.textTheme.bodySmall?.color?.withValues(alpha: 0.65);

    final title = game?.displayName ?? fallbackPackage;
    final installed = game?.installed ?? false;
    final running = game?.isRunning ?? false;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Objetivo: $title',
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                          letterSpacing: -0.2,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        game?.packageName ?? fallbackPackage,
                        style: TextStyle(fontSize: 13, color: subtle),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  onPressed: onRefresh,
                  icon: const Icon(Icons.refresh_rounded, size: 20),
                  tooltip: 'Actualizar estado',
                ),
              ],
            ),
            const SizedBox(height: 10),
            const Divider(),
            const SizedBox(height: 10),
            if (!installed)
              Text(
                'Aplicación no instalada en el dispositivo.',
                style: TextStyle(fontSize: 13, color: subtle),
              )
            else ...[
              _InfoRow(
                label: 'Versión',
                value: '${game!.versionName ?? '-'} (${game!.versionCode ?? '-'})',
              ),
              const SizedBox(height: 4),
              _InfoRow(
                label: 'Proceso',
                value: running ? 'Activo (PID ${game!.pid})' : 'Detenido',
                valueColor: running ? const Color(0xFF34C759) : subtle,
              ),
              const SizedBox(height: 4),
              _InfoRow(
                label: 'Ruta APK',
                value: game!.apkPath ?? 'No disponible',
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final String label;
  final String value;
  final Color? valueColor;

  const _InfoRow({
    required this.label,
    required this.value,
    this.valueColor,
  });

  @override
  Widget build(BuildContext context) {
    final subtle = Theme.of(context).textTheme.bodySmall?.color?.withValues(alpha: 0.65);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 72,
          child: Text(label, style: TextStyle(fontSize: 13, color: subtle)),
        ),
        Expanded(
          child: Text(
            value,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w500,
              color: valueColor,
            ),
          ),
        ),
      ],
    );
  }
}
