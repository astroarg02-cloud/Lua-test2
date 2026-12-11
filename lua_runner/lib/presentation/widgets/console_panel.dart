import 'package:material_ui/material_ui.dart';
import '../../domain/entities/console_entry.dart';

class ConsolePanel extends StatefulWidget {
  final List<ConsoleEntry> entries;
  final VoidCallback onClear;

  const ConsolePanel({
    super.key,
    required this.entries,
    required this.onClear,
  });

  @override
  State<ConsolePanel> createState() => _ConsolePanelState();
}

class _ConsolePanelState extends State<ConsolePanel> {
  final _scrollController = ScrollController();

  @override
  void didUpdateWidget(covariant ConsolePanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.entries.length != oldWidget.entries.length) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scrollController.hasClients) {
          _scrollController.animateTo(
            _scrollController.position.maxScrollExtent,
            duration: const Duration(milliseconds: 160),
            curve: Curves.easeOut,
          );
        }
      });
    }
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final subtle = Theme.of(context).textTheme.bodySmall?.color?.withValues(alpha: 0.6);

    return Card(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
            child: Row(
              children: [
                const Text(
                  'Consola',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
                ),
                const Spacer(),
                TextButton(
                  onPressed: widget.entries.isEmpty ? null : widget.onClear,
                  child: const Text('Limpiar'),
                ),
              ],
            ),
          ),
          const Divider(),
          Container(
            height: 210,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF121214) : const Color(0xFFF9F9FB),
              borderRadius: const BorderRadius.vertical(bottom: Radius.circular(16)),
            ),
            child: widget.entries.isEmpty
                ? Center(
                    child: Text(
                      'Sin salida registrada.',
                      style: TextStyle(fontSize: 13, color: subtle),
                    ),
                  )
                : ListView.builder(
                    controller: _scrollController,
                    itemCount: widget.entries.length,
                    itemBuilder: (_, index) {
                      final entry = widget.entries[index];
                      final color = switch (entry.stream) {
                        'stderr' => const Color(0xFFFF453A),
                        'system' => const Color(0xFF0A84FF),
                        _ => isDark ? const Color(0xFFE5E5EA) : const Color(0xFF1C1C1E),
                      };
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 3),
                        child: SelectableText(
                          entry.message,
                          style: TextStyle(
                            fontFamily: 'monospace',
                            fontSize: 12,
                            height: 1.35,
                            color: color,
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
