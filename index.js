
require('dotenv').config();const {
  Client, GatewayIntentBits, Partials,
  EmbedBuilder, Events, REST, Routes, SlashCommandBuilder,
  PermissionFlagsBits, ChannelType,
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Message, Partials.Channel],
});

const TOKEN     = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;

// ─── Channel names (create these in your server) ──────────────────────────────
const DATA_CHANNEL_NAME = '📦・bot-data';   // stores auto-replies & banned words
const LOG_CHANNEL_NAME  = '📋・mod-log';    // logs banned word usage

// ─── In-memory state ──────────────────────────────────────────────────────────
// autoReplies[guildId] = [ { trigger, reply } ]
const autoReplies = {};
// bannedWords[guildId] = [ word ]
const bannedWords = {};

// ════════════════════════════════════════════════════════════════════════════
//  SLASH COMMANDS
// ════════════════════════════════════════════════════════════════════════════
const commands = [

  // ── Auto-replies ────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('addreply')
    .setDescription('➕ أضف رد تلقائي')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o => o.setName('trigger').setDescription('الكلمة / الجملة المشغِّلة').setRequired(true))
    .addStringOption(o => o.setName('reply').setDescription('الرد التلقائي').setRequired(true)),

  new SlashCommandBuilder()
    .setName('removereply')
    .setDescription('🗑️ احذف رد تلقائي')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o => o.setName('trigger').setDescription('الكلمة / الجملة المشغِّلة').setRequired(true)),

  new SlashCommandBuilder()
    .setName('listreplies')
    .setDescription('📋 عرض قائمة الردود التلقائية'),

  // ── Banned words ────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('addword')
    .setDescription('🚫 أضف كلمة محظورة')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o => o.setName('word').setDescription('الكلمة المحظورة').setRequired(true)),

  new SlashCommandBuilder()
    .setName('removeword')
    .setDescription('✅ احذف كلمة محظورة')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o => o.setName('word').setDescription('الكلمة').setRequired(true)),

  new SlashCommandBuilder()
    .setName('listwords')
    .setDescription('📋 عرض قائمة الكلمات المحظورة')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  // ── Utility ─────────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('help')
    .setDescription('📖 عرض جميع الأوامر'),

].map(c => c.toJSON());

// ════════════════════════════════════════════════════════════════════════════
//  HELPERS — persistence via Discord channel messages
// ════════════════════════════════════════════════════════════════════════════

/** Get or create the data/log channel */
async function getChannel(guild, name, description = '') {
  let ch = guild.channels.cache.find(c => c.name === name && c.type === ChannelType.GuildText);
  if (!ch) {
    ch = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      topic: description,
      permissionOverwrites: [
        { id: guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel] },
      ],
      reason: 'Auto-created by AutoMod bot',
    });
  }
  return ch;
}

/** Serialize current state and post to data channel (replaces last bot message) */
async function saveData(guild) {
  const ch  = await getChannel(guild, DATA_CHANNEL_NAME, 'Bot persistent data — do not delete');
  const gid = guild.id;

  const payload = JSON.stringify({
    autoReplies: autoReplies[gid] ?? [],
    bannedWords: bannedWords[gid] ?? [],
  });

  // Find and delete previous data message from bot
  const msgs = await ch.messages.fetch({ limit: 20 });
  const old  = msgs.find(m => m.author.id === client.user.id && m.content.startsWith('```json'));
  if (old) await old.delete().catch(() => {});

  await ch.send(`\`\`\`json\n${payload}\n\`\`\``);
}

/** Load state from data channel on startup */
async function loadData(guild) {
  const gid = guild.id;
  autoReplies[gid] = [];
  bannedWords[gid] = [];

  try {
    const ch   = guild.channels.cache.find(c => c.name === DATA_CHANNEL_NAME);
    if (!ch) return;
    const msgs = await ch.messages.fetch({ limit: 20 });
    const data = msgs.find(m => m.author.id === client.user.id && m.content.startsWith('```json'));
    if (!data) return;

    const raw    = data.content.replace(/```json\n?/, '').replace(/\n?```/, '');
    const parsed = JSON.parse(raw);
    autoReplies[gid] = parsed.autoReplies ?? [];
    bannedWords[gid] = parsed.bannedWords ?? [];
    console.log(`✅ Loaded data for guild ${guild.name}: ${autoReplies[gid].length} replies, ${bannedWords[gid].length} banned words`);
  } catch (e) {
    console.error('loadData error:', e);
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  READY
// ════════════════════════════════════════════════════════════════════════════
client.once(Events.ClientReady, async () => {
  console.log(`✅ AutoMod Bot ready as ${client.user.tag}`);
  client.user.setActivity('/help | AutoMod Bot', { type: 3 });

  // Register slash commands
  if (CLIENT_ID) {
    try {
      const rest = new REST({ version: '10' }).setToken(TOKEN);
      await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
      console.log('✅ Slash commands registered.');
    } catch (err) {
      console.error('❌ Slash commands error:', err);
    }
  }

  // Load data for all guilds
  for (const guild of client.guilds.cache.values()) {
    await loadData(guild);
  }
});

// Load data when bot joins a new guild
client.on(Events.GuildCreate, async (guild) => {
  await loadData(guild);
});

// ════════════════════════════════════════════════════════════════════════════
//  MESSAGE HANDLER — auto-replies + banned words
// ════════════════════════════════════════════════════════════════════════════
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;

  const gid     = message.guild.id;
  const content = message.content.toLowerCase();

  // ── Check banned words ──────────────────────────────────────────────────
  const words   = bannedWords[gid] ?? [];
  const matched = words.find(w => content.includes(w.toLowerCase()));

  if (matched) {
    // Delete the message
    await message.delete().catch(() => {});

    // Warn the user
    await message.channel.send(
      `⚠️ <@${message.author.id}> رسالتك تحتوي على كلمة محظورة وتم حذفها.`
    ).then(m => setTimeout(() => m.delete().catch(() => {}), 5000));

    // Log to mod-log channel
    try {
      const logCh = await getChannel(message.guild, LOG_CHANNEL_NAME, 'Banned word logs');
      const embed = new EmbedBuilder()
        .setTitle('🚫 كلمة محظورة')
        .setColor('#ed4245')
        .addFields(
          { name: '👤 العضو',      value: `<@${message.author.id}> (${message.author.tag})`, inline: false },
          { name: '📍 القناة',     value: `<#${message.channel.id}>`,                        inline: true  },
          { name: '🔤 الكلمة',     value: `\`${matched}\``,                                  inline: true  },
          { name: '💬 الرسالة',    value: message.content.slice(0, 200) || '—',              inline: false },
          { name: '🕐 الوقت',      value: `<t:${Math.floor(Date.now() / 1000)}:F>`,          inline: false },
        )
        .setThumbnail(message.author.displayAvatarURL())
        .setTimestamp();
      await logCh.send({ embeds: [embed] });
    } catch (e) {
      console.error('Log error:', e);
    }
    return; // don't process auto-replies after banning
  }

  // ── Check auto-replies ──────────────────────────────────────────────────
  const replies = autoReplies[gid] ?? [];
  for (const { trigger, reply } of replies) {
    if (content.includes(trigger.toLowerCase())) {
      await message.reply(reply);
      break;
    }
  }
});

// ════════════════════════════════════════════════════════════════════════════
//  SLASH COMMAND HANDLER
// ════════════════════════════════════════════════════════════════════════════
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const { commandName, guild, user } = interaction;
  const gid = guild?.id;

  autoReplies[gid] ??= [];
  bannedWords[gid]  ??= [];

  // ── /addreply ─────────────────────────────────────────────────────────────
  if (commandName === 'addreply') {
    const trigger = interaction.options.getString('trigger').toLowerCase().trim();
    const reply   = interaction.options.getString('reply').trim();

    const exists = autoReplies[gid].find(r => r.trigger === trigger);
    if (exists) {
      return interaction.reply({ content: `❌ يوجد رد تلقائي لهذه الكلمة بالفعل. احذفه أولاً بـ \`/removereply\`.`, ephemeral: true });
    }

    autoReplies[gid].push({ trigger, reply });
    await saveData(guild);

    return interaction.reply({
      embeds: [new EmbedBuilder()
        .setTitle('✅ تم إضافة الرد التلقائي')
        .setColor('#57f287')
        .addFields(
          { name: '🔤 المشغِّل', value: `\`${trigger}\``, inline: true },
          { name: '💬 الرد',    value: reply,              inline: true },
        )
        .setFooter({ text: `بواسطة ${user.tag}` })
        .setTimestamp()],
    });
  }

  // ── /removereply ──────────────────────────────────────────────────────────
  if (commandName === 'removereply') {
    const trigger = interaction.options.getString('trigger').toLowerCase().trim();
    const before  = autoReplies[gid].length;
    autoReplies[gid] = autoReplies[gid].filter(r => r.trigger !== trigger);

    if (autoReplies[gid].length === before)
      return interaction.reply({ content: `❌ لم أجد ردًا تلقائيًا لـ \`${trigger}\`.`, ephemeral: true });

    await saveData(guild);
    return interaction.reply({
      embeds: [new EmbedBuilder()
        .setTitle('🗑️ تم حذف الرد التلقائي')
        .setColor('#ed4245')
        .setDescription(`تم حذف الرد التلقائي لـ \`${trigger}\`.`)
        .setFooter({ text: `بواسطة ${user.tag}` })
        .setTimestamp()],
    });
  }

  // ── /listreplies ──────────────────────────────────────────────────────────
  if (commandName === 'listreplies') {
    const list = autoReplies[gid];
    if (!list.length)
      return interaction.reply({ content: '📋 لا يوجد ردود تلقائية بعد.', ephemeral: true });

    const lines = list.map((r, i) => `**${i + 1}.** \`${r.trigger}\` ← ${r.reply}`);
    const embed = new EmbedBuilder()
      .setTitle('📋 قائمة الردود التلقائية')
      .setColor('#5865f2')
      .setDescription(lines.join('\n'))
      .setFooter({ text: `${list.length} رد تلقائي` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  // ── /addword ──────────────────────────────────────────────────────────────
  if (commandName === 'addword') {
    const word = interaction.options.getString('word').toLowerCase().trim();

    if (bannedWords[gid].includes(word))
      return interaction.reply({ content: `❌ الكلمة \`${word}\` محظورة بالفعل.`, ephemeral: true });

    bannedWords[gid].push(word);
    await saveData(guild);

    return interaction.reply({
      embeds: [new EmbedBuilder()
        .setTitle('🚫 تم إضافة كلمة محظورة')
        .setColor('#ed4245')
        .setDescription(`تم إضافة \`${word}\` لقائمة الكلمات المحظورة.`)
        .setFooter({ text: `بواسطة ${user.tag}` })
        .setTimestamp()],
    });
  }

  // ── /removeword ───────────────────────────────────────────────────────────
  if (commandName === 'removeword') {
    const word   = interaction.options.getString('word').toLowerCase().trim();
    const before = bannedWords[gid].length;
    bannedWords[gid] = bannedWords[gid].filter(w => w !== word);

    if (bannedWords[gid].length === before)
      return interaction.reply({ content: `❌ الكلمة \`${word}\` غير موجودة في القائمة.`, ephemeral: true });

    await saveData(guild);
    return interaction.reply({
      embeds: [new EmbedBuilder()
        .setTitle('✅ تم رفع الحظر')
        .setColor('#57f287')
        .setDescription(`تم حذف \`${word}\` من قائمة الكلمات المحظورة.`)
        .setFooter({ text: `بواسطة ${user.tag}` })
        .setTimestamp()],
    });
  }

  // ── /listwords ────────────────────────────────────────────────────────────
  if (commandName === 'listwords') {
    const list = bannedWords[gid];
    if (!list.length)
      return interaction.reply({ content: '📋 لا يوجد كلمات محظورة بعد.', ephemeral: true });

    const embed = new EmbedBuilder()
      .setTitle('🚫 قائمة الكلمات المحظورة')
      .setColor('#ed4245')
      .setDescription(list.map((w, i) => `**${i + 1}.** \`${w}\``).join('\n'))
      .setFooter({ text: `${list.length} كلمة محظورة` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  // ── /help ─────────────────────────────────────────────────────────────────
  if (commandName === 'help') {
    return interaction.reply({
      embeds: [new EmbedBuilder()
        .setTitle('📖 AutoMod Bot — الأوامر')
        .setColor('#5865f2')
        .addFields(
          { name: '**🤖 الردود التلقائية**', value: '\u200b', inline: false },
          { name: '`/addreply <مشغِّل> <رد>`', value: 'أضف رد تلقائي',          inline: false },
          { name: '`/removereply <مشغِّل>`',  value: 'احذف رد تلقائي',          inline: false },
          { name: '`/listreplies`',           value: 'عرض قائمة الردود',         inline: false },
          { name: '**🚫 الكلمات المحظورة**',  value: '\u200b',                   inline: false },
          { name: '`/addword <كلمة>`',        value: 'أضف كلمة محظورة',          inline: false },
          { name: '`/removeword <كلمة>`',     value: 'احذف كلمة محظورة',         inline: false },
          { name: '`/listwords`',             value: 'عرض قائمة الكلمات',        inline: false },
        )
        .addFields({
          name: '💡 كيف يعمل نظام الحفظ؟',
          value: `البوت يحفظ البيانات تلقائياً في قناة \`${DATA_CHANNEL_NAME}\`\nوعند إعادة التشغيل يقرأ البيانات منها.`,
        })
        .setTimestamp()],
      ephemeral: true,
    });
  }
});

// ════════════════════════════════════════════════════════════════════════════
//  LOGIN
// ════════════════════════════════════════════════════════════════════════════
const express = require('express');
const app = express();

app.get('/', (req, res) => {
  res.send('Bot is alive ✅');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🌐 Web server running on port ${PORT}`);
});
client.login(TOKEN);
