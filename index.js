const { Client, GatewayIntentBits, Partials, SlashCommandBuilder, Routes, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { REST } = require('@discordjs/rest');
const { Pool } = require('pg');
const express = require('express');

// --- Uptime Server wew ---
const app = express();
app.get('/', (req, res) => res.send('Bot is Active!'));
app.listen(process.env.PORT || 3000);

// --- البيانات الصريحة (IDs) ---
const TOKEN = "MTE1NTkyMDg0MDUyNTg5Mzc3Mw.GNOHeu.JlXsbRwtHkO7UhmyEClzZu6ehuP1JZ4QxtABYo";
const CLIENT_ID = "1155920840525893773";
const GUILD_ID = "1282713448698085386";

// --- إعداد PostgreSQL ---
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bot_settings (
      guild_id TEXT PRIMARY KEY,
      log_channel_id TEXT,
      blocked_words JSONB DEFAULT '[]',
      responses JSONB DEFAULT '{}'
    )
  `);
  console.log('✅ PostgreSQL Database Initialized');
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ],
  partials: [Partials.Message, Partials.Channel]
});

client.once("ready", async () => {
  await initDB();
  console.log(`Logged in as ${client.user.tag}`);

  // تعريف الأوامر مع التأكد من أن كل الوصف نصوص صريحة
  const commands = [
    new SlashCommandBuilder()
      .setName('add-word')
      .setDescription('إضافة كلمة محظورة')
      .addStringOption(o => o.setName('word').setDescription('الكلمة').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    new SlashCommandBuilder()
      .setName('set-logs')
      .setDescription('تحديد روم اللوق')
      .addChannelOption(o => o.setName('channel').setDescription('الروم').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('add-response')
      .setDescription('إضافة رد تلقائي')
      .addStringOption(o => o.setName('trigger').setDescription('الكلمة').setRequired(true))
      .addStringOption(o => o.setName('reply').setDescription('الرد').setRequired(true))
  ].map(command => command.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    // إرسال الأوامر مع تحويل IDs لنصوص يدوياً للضمان
    await rest.put(
      Routes.applicationGuildCommands(String(CLIENT_ID), String(GUILD_ID)),
      { body: commands }
    );
    console.log('✅ Slash Commands Registered Successfully!');
  } catch (error) {
    console.error('❌ Commands Registration Error:', error);
  }
});

async function getSettings(guildId) {
  const res = await pool.query('SELECT * FROM bot_settings WHERE guild_id = $1', [guildId]);
  if (res.rows.length === 0) {
    const newRow = await pool.query('INSERT INTO bot_settings (guild_id) VALUES ($1) RETURNING *', [guildId]);
    return newRow.rows[0];
  }
  return res.rows[0];
}

client.on("messageCreate", async (message) => {
  if (message.author.bot || !message.guildId) return;
  const settings = await getSettings(message.guildId);

  // 1. فحص الكلمات المحظورة
  const words = settings.blocked_words || [];
  const found = words.find(w => message.content.toLowerCase().includes(w.toLowerCase()));

  if (found) {
    try {
      await message.delete();
      if (settings.log_channel_id) {
        const logChan = client.channels.cache.get(settings.log_channel_id);
        if (logChan) {
          const logEmbed = new EmbedBuilder()
            .setTitle("🚫 تم حذف رسالة محظورة")
            .setColor(0xFF0000)
            .addFields(
              { name: "بواسطة:", value: `${message.author} (\`${message.author.id}\`)`, inline: true },
              { name: "الكلمة:", value: `||${found}||`, inline: true },
              { name: "المحتوى الكامل:", value: message.content || "غير نصي" },
              { name: "التوقيت:", value: `<t:${Math.floor(Date.now() / 1000)}:F>` }
            )
            .setTimestamp();
          logChan.send({ embeds: [logEmbed] });
        }
      }
    } catch (e) { console.log("Delete error:", e.message); }
    return;
  }

  // 2. الردود التلقائية
  const responses = settings.responses || {};
  if (responses[message.content]) {
    message.reply(responses[message.content]);
  }
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const settings = await getSettings(interaction.guildId);

  if (interaction.commandName === "add-word") {
    const word = interaction.options.getString("word").toLowerCase();
    let words = settings.blocked_words || [];
    if (words.includes(word)) return interaction.reply("الكلمة موجودة مسبقاً.");
    words.push(word);
    await pool.query('UPDATE bot_settings SET blocked_words = $1 WHERE guild_id = $2', [JSON.stringify(words), interaction.guildId]);
    return interaction.reply(`✅ تمت إضافة **${word}** للمنع.`);
  }

  if (interaction.commandName === "set-logs") {
    const channel = interaction.options.getChannel("channel");
    await pool.query('UPDATE bot_settings SET log_channel_id = $1 WHERE guild_id = $2', [channel.id, interaction.guildId]);
    return interaction.reply(`✅ تم ضبط روم اللوق على: ${channel}`);
  }

  if (interaction.commandName === "add-response") {
    const trigger = interaction.options.getString("trigger");
    const reply = interaction.options.getString("reply");
    let resps = settings.responses || {};
    resps[trigger] = reply;
    await pool.query('UPDATE bot_settings SET responses = $1 WHERE guild_id = $2', [JSON.stringify(resps), interaction.guildId]);
    return interaction.reply(`✅ تم حفظ الرد التلقائي.`);
  }
});

client.login(TOKEN);
    
