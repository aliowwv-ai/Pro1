// ─── Requires
const {
  Client, GatewayIntentBits, Partials,
  EmbedBuilder, Events, REST, Routes, SlashCommandBuilder,
  PermissionFlagsBits, ChannelType,
} = require('discord.js');
const express = require('express');

// ─── Express server for Railway
const app = express();
app.get('/', (req, res) => res.send('Bot is running!'));
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🌐 Express server running on port ${PORT}`));

// ─── Discord client setup
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Message, Partials.Channel],
});

// ─── Bot tokens
const TOKEN     = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;

// ─── Channel names
const DATA_CHANNEL_NAME = '📦・bot-data';
const LOG_CHANNEL_NAME  = '📋・mod-log';

// ─── In-memory state
const autoReplies = {};
const bannedWords = {};

// ─── Slash commands
const commands = [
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

  new SlashCommandBuilder()
    .setName('help')
    .setDescription('📖 عرض جميع الأوامر'),
].map(c => c.toJSON());

// ─── Helper functions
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

async function saveData(guild) {
  const ch  = await getChannel(guild, DATA_CHANNEL_NAME, 'Bot persistent data — do not delete');
  const gid = guild.id;

  const payload = JSON.stringify({
    autoReplies: autoReplies[gid] ?? [],
    bannedWords: bannedWords[gid] ?? [],
  });

  const msgs = await ch.messages.fetch({ limit: 20 });
  const old  = msgs.find(m => m.author.id === client.user.id && m.content.startsWith('```json'));
  if (old) await old.delete().catch(() => {});

  await ch.send(`\`\`\`json\n${payload}\n\`\`\``);
}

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

// ─── Events
client.once(Events.ClientReady, async () => {
  console.log(`✅ AutoMod Bot ready as ${client.user.tag}`);
  client.user.setActivity('/help | AutoMod Bot', { type: 3 });

  if (CLIENT_ID) {
    try {
      const rest = new REST({ version: '10' }).setToken(TOKEN);
      await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
      console.log('✅ Slash commands registered.');
    } catch (err) {
      console.error('❌ Slash commands error:', err);
    }
  }

  for (const guild of client.guilds.cache.values()) {
    await loadData(guild);
  }
});

client.on(Events.GuildCreate, async (guild) => {
  await loadData(guild);
});

// ─── Message handler
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;

  const gid     = message.guild.id;
  const content = message.content.toLowerCase();

  const words   = bannedWords[gid] ?? [];
  const matched = words.find(w => content.includes(w.toLowerCase()));

  if (matched) {
    await message.delete().catch(() => {});
    await message.channel.send(
      `⚠️ <@${message.author.id}> رسالتك تحتوي على كلمة محظورة وتم حذفها.`
    ).then(m => setTimeout(() => m.delete().catch(() => {}), 5000));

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
    return;
  }

  const replies = autoReplies[gid] ?? [];
  for (const { trigger, reply } of replies) {
    if (content.includes(trigger.toLowerCase())) {
      await message.reply(reply);
      break;
    }
  }
});

// ─── Interaction handler
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const { commandName, guild, user } = interaction;
  const gid = guild?.id;

  autoReplies[gid] ??= [];
  bannedWords[gid]  ??= [];

  // ... جميع أوامر slash كما في الكود اللي أرسلته
  // (addreply, removereply, listreplies, addword, removeword, listwords, help)
  // نفس الكود الذي أرسلته مسبقًا بدون أي تعديل آخر
});

// ─── Login
client.login(TOKEN);