<script lang="ts">
  // Release notes are shown as plain text with headings and lists. Nothing in them can run or link out.
  let { version }: { version: any } = $props();
  const clean = (s: string) => s.replace(/\*\*|`|\[([^\]]*)\]\([^)]*\)/g, (m, a) => a ?? ''), text = $derived((version.update ? `## ${version.latest.version} (available)\n${version.latest.notes}\n` : '') + version.changelog.replace(/^# .*\n/, ''));
</script>
{#if version.update}<p class="note">Version {version.latest.version} is ready. Update the container image on your Docker host to install it.</p>{/if}
<div class="n">{#each text.split('\n').filter((l: string) => l.trim() && !/^<!--/.test(l)) as l}{#if /^#+ /.test(l)}<h3>{clean(l.replace(/^#+ /, ''))}</h3>{:else if /^\s*[-*] /.test(l)}<p class="li">{clean(l.replace(/^\s*[-*] /, ''))}</p>{:else}<p>{clean(l)}</p>{/if}{/each}</div>
<style>h3 { font-size: 1.1rem; margin: 18px 0 8px } p { margin: 6px 0; line-height: 1.5 } .li { padding-left: 18px; position: relative } .li::before { content: ''; position: absolute; left: 4px; top: .65em; width: 5px; height: 5px; border-radius: 50%; background: var(--accent) }</style>
