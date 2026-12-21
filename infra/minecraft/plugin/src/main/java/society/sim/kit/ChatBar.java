package society.sim.kit;

import com.google.gson.JsonParseException;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import net.kyori.adventure.key.Key;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.serializer.gson.GsonComponentSerializer;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.server.RemoteServerCommandEvent;
import org.bukkit.event.server.ServerCommandEvent;

/**
 * Where a person's chat goes, said just above the box they type in: "Chat: everyone", "Chat: my team", "Chat: Ana"
 * (Álvaro, 2026-12-21: "you see whether you are writing into the team, to someone or in general"). The only part of
 * the screen a server can place near the bottom is the action bar, so the label is drawn there, moved to the
 * bottom-left corner by the pack's chat font (Panel.CHAT_DROP) and the schedule's own distance from the centre
 * (/hud left); without the pack it is the action bar's plain line. Everything else meant for the action bar (the
 * kit's replies, the engine's notices over RCON) is shown beside it, centred as before, for NOTICE_MS.
 */
final class ChatBar implements Listener {
  static final long NOTICE_MS = 3000;
  record Notice(Component text, long until) {}

  private final SimKit kit;
  private final Map<String, Notice> notices = new ConcurrentHashMap<>();

  ChatBar(SimKit kit) { this.kit = kit; }

  /** The label's words for whom a person talks to: everyone (null), their team, or one person. */
  static String words(String to) { return "Chat: " + (to == null ? "everyone" : SimKit.TEAM.equals(to) ? "my team" : to); }

  /** The colour of the chat lines it leads to: white for everyone, green for the team, purple for a whisper. */
  static NamedTextColor colour(String to) {
    return to == null ? NamedTextColor.WHITE : SimKit.TEAM.equals(to) ? NamedTextColor.GREEN : NamedTextColor.LIGHT_PURPLE;
  }

  /**
   * The action bar with the pack: the label (null: none) starting x pixels from the screen's centre in the chat font,
   * then the notice (null: none) centred as the client would centre it; 0 pixels wide in all, so the client's own
   * centring moves nothing.
   */
  static Component packed(String label, NamedTextColor colour, int x, Component notice) {
    Key font = Key.key("simkit", Panel.CHAT_FONT);
    TextComponent.Builder out = Component.text();
    if (label != null) {
      String text = Panel.ascii(label);
      out.append(Panel.move(x, font)).append(Component.text(text, colour).font(font)).append(Panel.move(-x - Panel.width(text), font));
    }
    if (notice != null) {
      int w = Panel.width(Panel.ascii(PlainTextComponentSerializer.plainText().serialize(notice))), half = w / 2;
      out.append(Panel.move(-half, font)).append(notice).append(Panel.move(-(w - half), font));
    }
    return out.build();
  }

  /** Something for the person's action bar, shown for NOTICE_MS beside the chat label. */
  void notice(Player p, Component text) {
    notices.put(p.getName(), new Notice(text, System.currentTimeMillis() + NOTICE_MS));
    show(p);
  }

  /** The person's action bar as it stands: the label (unless /hud hid the screen) and any notice still due. */
  void show(Player p) {
    Notice n = notices.get(p.getName());
    if (n != null && n.until() < System.currentTimeMillis()) { notices.remove(p.getName()); n = null; }
    String to = kit.talkingTo.get(p.getName());
    boolean label = !kit.hud.hidden(p);
    if (kit.hud.packed(p)) p.sendActionBar(packed(label ? words(to) : null, colour(to), -kit.hud.left(p), n == null ? null : n.text()));
    else if (n != null) p.sendActionBar(n.text());
    else if (label) p.sendActionBar(Component.text(words(to), colour(to)));
  }

  /** Every second, so the label never fades (the client fades an action bar after three seconds). */
  void tick() { for (Player p : kit.hud.people()) show(p); }

  void forget(String name) { notices.remove(name); }

  /**
   * The engine's notices come as `title <name> actionbar <json>` over RCON (src/sim/people.ts): for a person they are
   * shown beside the label, which would otherwise cover them within a second.
   */
  @EventHandler(priority = EventPriority.LOWEST, ignoreCancelled = true)
  public void onRcon(RemoteServerCommandEvent e) { onConsole(e); }

  @EventHandler(priority = EventPriority.LOWEST, ignoreCancelled = true)
  public void onConsole(ServerCommandEvent e) {
    String[] w = e.getCommand().replaceFirst("^/", "").split(" ", 4);
    if (w.length < 4 || !w[0].replaceFirst("^minecraft:", "").toLowerCase(Locale.ROOT).equals("title") || !w[2].equals("actionbar")) return;
    Player p = Bukkit.getPlayerExact(w[1]);
    if (p == null || !kit.isPerson(p)) return;
    try {
      Component c = GsonComponentSerializer.gson().deserialize(w[3]);
      e.setCancelled(true);
      notice(p, c);
    } catch (JsonParseException | IllegalStateException ignored) {
      // not JSON: left to the server, as typed
    }
  }
}
