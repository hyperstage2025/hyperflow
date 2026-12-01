// Development self-check, only active when HS_SMOKE is set to an output folder.
// Opens each screen, saves a screenshot of it, records console errors, then quits.
const fs = require("fs");
const path = require("path");
const settings = require("./settings");

module.exports = async function smoke(win, app) {
  const out = process.env.HS_SMOKE;
  fs.mkdirSync(out, { recursive: true });
  const log = [];
  win.webContents.on("console-message", (_e, level, message) => { if (level >= 2) log.push("console: " + message); });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const shot = async (name) => { await wait(700); fs.writeFileSync(path.join(out, name + ".png"), (await win.webContents.capturePage()).toPNG()); };
  try {
    if (process.env.HS_SMOKE_WORKSPACE) settings.update({ workspace: process.env.HS_SMOKE_WORKSPACE });
    await js("boot()");
    await shot("1_projects");
    const hasProject = await js("S.projects.length > 0");
    if (hasProject) {
      await js("S.tab='brief'; openProject(S.projects[0].id)"); await shot("2_brief");
      await js("S.tab='concept'; render()"); await shot("3_concept");
      await js("S.tab='board'; render()"); await shot("4_board");
      await js("S.tab='video'; render()"); await shot("5_video");
      await js("confirmGenerate('image', [{ title: '시험 항목 1', prompt: 'test prompt one' }, '시험 항목 2'], 'cut'); 0"); await shot("6_approval");
      await js("closeDialog()");
      if (await js("S.cur.artworks.length > 0")) {
        await js("S.tab='brief'; render()"); await shot("2b_brief_artwork");
        await js("S.tab='board'; render(); splitDialog(); 0"); await shot("9_split");
        await js("closeDialog(); 0");
        await js("cropDialog(allCuts()[0] || { id: 'x', title: '시험 컷' }); 0"); await shot("10_crop");
        await js("closeDialog(); 0");
        if (process.env.HS_SMOKE_SPLIT) {
          // real split through the main process, then reload and capture the board
          await js("call('board:splitArtwork', { id: S.cur.id, sectionIndex: 0, artwork: S.cur.artworks[0].name, count: 4, seconds: 5 }).then(() => reloadProject())");
          await js("S.tab='board'; render()"); await shot("11_board_after_split");
          // what the writer AI would be sent, and the reference an image tool would get for cut 2
          const images = require("./images");
          const { Workspace } = require("./workspace");
          const ws = new Workspace(settings.publicView().workspace);
          const id = await js("S.cur.id");
          const look = images.forWriter(ws.artworkFiles(id).map((f) => ({ path: f, label: "Source artwork" })), 10);
          log.push("writer images: " + look.images.length + " (" + look.images.map((i) => Math.round(i.data.length * 0.75 / 1024) + "KB").join(", ") + ")");
          log.push("writer notes: " + look.notes.join(" | "));
          const reg = await js("JSON.stringify(allCuts()[1].artRegion)");
          const ref = images.forTool(ws.artworkFiles(id)[0], JSON.parse(reg));
          log.push("tool ref for cut 2: " + JSON.stringify(images.size(ref)) + " " + ref);
          log.push("cuts after split: " + (await js("JSON.stringify(allCuts().map(c => [c.title, c.imageInfo && c.imageInfo.name, c.artRegion && c.artRegion.from.toFixed(2)]))")));
        }
      }
    }
    await js("S.view='presets'; render()"); await shot("7_presets");
    await js("S.view='settings'; render()"); await shot("8_settings");
    log.push("tools: " + JSON.stringify(await js("S.tools.map(t => t.id + ':' + t.hasKey)")));
    log.push("projects: " + (await js("S.projects.length")) + ", genres: " + (await js("S.presets.genres.length")) + ", styles: " + (await js("S.presets.styles.length")) + ", templates: " + (await js("S.presets.templates.length")));
  } catch (e) {
    log.push("smoke error: " + (e && e.stack ? e.stack : e));
  }
  fs.writeFileSync(path.join(out, "log.txt"), log.join("\n"), "utf8");
  app.quit();
};
