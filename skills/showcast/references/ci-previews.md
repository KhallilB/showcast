# Share a preview

Add one step to your GitHub Actions job. Use a GitHub-hosted runner with Node 22.6+ and Bash. The action writes a **View Showcast preview** link in the job summary and returns it as `steps.preview.outputs.url` for later steps. It works with read-only repository permissions and needs no additional secrets.

## Share a recording for seven days

Run your recording first. Pass the path to one GIF, MP4, or WebM that still exists on the same runner. If your script uses `withTemporaryRecording`, write the preview outside its temporary directory before the callback ends.

```yaml
- name: Share walkthrough
  id: preview
  uses: KhallilB/showcast/actions/preview@main
  with:
    path: demo-output/walkthrough.mp4
    retention-days: 7
```

For a readable GIF, frame the active control and start just before the click. For example, `gifPreview: { startSeconds: 4, durationSeconds: 5, width: 800 }` shows seconds 4–9 of the take. Include the visible result before the loop restarts.

Reviewers open the summary link while signed into GitHub with read access to the repo. GitHub serves the single file and expires it automatically. You can omit `retention-days` to use seven days. Use distinct filenames for multiple previews in the same run because a later upload replaces an artifact with the same filename.

## Use your own URL

If your deploy job already returns a shareable HTTPS URL, pass it directly. A GIF, video, or preview page works. This step just links the URL, so it also works without recording or installing Showcast. Use a URL intended for your reviewers. Anyone who can read the summary can see the full link.

```yaml
- name: Share hosted preview
  id: preview
  uses: KhallilB/showcast/actions/preview@main
  with:
    url: ${{ steps.deploy.outputs.preview_url }}
```

To record the deployed app itself, pass its test deployment URL to `createStudioStage(chromium, { appUrl })` in your recording script. Pass the resulting media file to the action.

Replace the deploy output with your host's output or `${{ vars.SHOWCAST_PREVIEW_URL }}`. If you supply both inputs, the URL wins and the file upload is skipped. For reproducible workflows, pin the action to the full Showcast commit SHA you tested.

For inline playback of a GIF in a README or PR, point Markdown at a direct image URL. Use a regular link for an MP4, WebM, or preview page.

```markdown
![Walkthrough](https://media.example.com/readme/walkthrough.gif)
[Watch the video](https://media.example.com/readme/walkthrough.mp4)
```

Keep the README URL stable. For temporary PR images, have your existing upload step write to a separate prefix such as `pr/42/<commit>/` and configure expiry for that prefix at the host. GitHub artifact retention applies only to files uploaded to Actions.
