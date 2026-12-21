package society.sim.kit;

import com.sun.net.httpserver.HttpServer;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import javax.imageio.ImageIO;

/**
 * The kit's resource pack, written here and served by this plugin (nothing is downloaded): the fonts the schedule
 * panel is drawn in (Panel) and a see-through white boss bar, so the panel's bar carries text and shows no bar.
 * Every glyph comes from the client's own font texture (minecraft:font/ascii.png); a font only moves it down the
 * screen (its ascent) or moves the pen sideways (space advances), the trick big servers draw their screens with.
 * It may also replace default player skins with a role's picture (skin()). The client is asked once to accept it
 * as a person joins (Hud.join).
 */
final class Pack {
  /** Inside the container; compose.yml maps it to 127.0.0.1 on the host. */
  static final int PORT = intEnv("SIMKIT_PACK_PORT", 25580);
  /** Where the client fetches it: the client runs on the same machine as the server. */
  static final String URL = env("SIMKIT_PACK_URL", "http://localhost:" + PORT + "/simkit-pack.zip");

  /** The pack as served now: rebuilt when a role's skin is added (SimKit "skin"), so a new hash. */
  volatile byte[] zip;
  volatile String sha1;
  /** Default skins replaced, by texture ("wide/noor"): the picture of a role's skin (src/world/minecraft/skins.ts). */
  private final Map<String, byte[]> skins = new TreeMap<>();
  private HttpServer server;

  Pack() { rebuild(); }

  /** A default skin drawn as this picture from now on. */
  synchronized void skin(String texture, byte[] png) {
    skins.put(texture, png);
    rebuild();
  }

  synchronized void clearSkins() {
    if (skins.isEmpty()) return;
    skins.clear();
    rebuild();
  }

  private void rebuild() {
    byte[] z = build(skins);
    sha1 = sha1(z);
    zip = z;
  }

  /** Serves the pack; false when the port is taken (the panel then stays off and the sidebar shows the period). */
  boolean serve() {
    try {
      server = HttpServer.create(new InetSocketAddress(PORT), 0);
      server.createContext("/simkit-pack.zip", ex -> {
        byte[] z = zip;
        ex.getResponseHeaders().set("Content-Type", "application/zip");
        ex.sendResponseHeaders(200, z.length);
        try (OutputStream out = ex.getResponseBody()) { out.write(z); }
      });
      server.start();
      return true;
    } catch (IOException e) {
      return false;
    }
  }

  void stop() { if (server != null) server.stop(0); }

  static byte[] build(Map<String, byte[]> skins) {
    try {
      ByteArrayOutputStream bytes = new ByteArrayOutputStream();
      try (ZipOutputStream z = new ZipOutputStream(bytes)) {
        put(z, "pack.mcmeta", "{\"pack\":{\"pack_format\":34,\"supported_formats\":{\"min_inclusive\":34,\"max_inclusive\":34},"
          + "\"description\":\"sim-society student kit: the schedule panel\"}}");
        for (int i = 0; i < Panel.LINES; i++) put(z, "assets/simkit/font/" + Panel.font(i) + ".json", Panel.fontJson(i));
        put(z, "assets/simkit/font/" + Panel.CHAT_FONT + ".json", Panel.chatFontJson());
        byte[] clear = clearPng(182, 5);
        put(z, "assets/minecraft/textures/gui/sprites/boss_bar/white_background.png", clear);
        put(z, "assets/minecraft/textures/gui/sprites/boss_bar/white_progress.png", clear);
        for (var s : skins.entrySet()) put(z, "assets/minecraft/textures/entity/player/" + s.getKey() + ".png", s.getValue());
      }
      return bytes.toByteArray();
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  private static void put(ZipOutputStream z, String path, String text) throws IOException { put(z, path, text.getBytes(StandardCharsets.UTF_8)); }

  private static void put(ZipOutputStream z, String path, byte[] data) throws IOException {
    ZipEntry e = new ZipEntry(path);
    e.setTime(0); // the same bytes every build, so the same hash: the client keeps its copy
    z.putNextEntry(e);
    z.write(data);
    z.closeEntry();
  }

  private static byte[] clearPng(int w, int h) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB), "png", out);
    return out.toByteArray();
  }

  private static String sha1(byte[] data) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-1").digest(data));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static String env(String k, String def) { String v = System.getenv(k); return v == null || v.isBlank() ? def : v; }

  private static int intEnv(String k, int def) {
    try { return Integer.parseInt(env(k, String.valueOf(def))); } catch (NumberFormatException e) { return def; }
  }
}
