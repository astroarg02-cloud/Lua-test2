import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import '../../domain/entities/lua_script.dart';

class ScriptListTile extends StatelessWidget {
  final LuaScript script;
  final bool selected;
  final VoidCallback onTap;
  final VoidCallback onLongPress;
  final Future<bool> Function() onConfirmDelete;

  const ScriptListTile({
    super.key,
    required this.script,
    required this.selected,
    required this.onTap,
    required this.onLongPress,
    required this.onConfirmDelete,
  });

  @override
  Widget build(BuildContext context) {
    final accent = Theme.of(context).colorScheme.primary;
    final subtle = Theme.of(context).textTheme.bodySmall?.color?.withValues(alpha: 0.6);
    final date = script.modifiedAt;
    final formattedDate =
        '${date.day.toString().padLeft(2, '0')}/${date.month.toString().padLeft(2, '0')} '
        '${date.hour.toString().padLeft(2, '0')}:${date.minute.toString().padLeft(2, '0')}';

    return Dismissible(
      key: ValueKey(script.id),
      direction: DismissDirection.endToStart,
      background: Container(
        alignment: Alignment.centerRight,
        padding: const EdgeInsets.only(right: 20),
        color: const Color(0xFFFF3B30),
        child: const Text(
          'Eliminar',
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
        ),
      ),
      confirmDismiss: (_) async {
        await HapticFeedback.mediumImpact();
        return onConfirmDelete();
      },
      child: InkWell(
        onTap: onTap,
        onLongPress: () {
          HapticFeedback.selectionClick();
          onLongPress();
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOutCubic,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
          color: selected ? accent.withValues(alpha: 0.08) : Colors.transparent,
          child: Row(
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 160),
                width: 20,
                height: 20,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: selected ? accent : (subtle ?? Colors.grey),
                    width: selected ? 6 : 1.5,
                  ),
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      script.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        letterSpacing: -0.1,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${script.formattedSize}  -  $formattedDate',
                      style: TextStyle(fontSize: 12, color: subtle),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
