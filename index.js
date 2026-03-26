const { Client, GatewayIntentBits, Partials, SlashCommandBuilder, Routes, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { REST } = require('@discordjs/rest');
const fs = require('fs');
const express = require('express');

// --- Uptime Server ---
const app = express();
app.get('/', (req, res) => res.send('Bot is Active without Database!'));
app.listen(process.env.PORT || 3000);

// --- البيانات الصريحة ---
const TOKEN = "MTE1NTkyMDg0MDUyNTg5Mzc3Mw.GNOHeu.JlXsbRwtHkO7UhmyEClzZu6ehuP1JZ4QxtABYo";
const CLIENT_ID = "1155920840525893773";
const GUILD_ID = "1282713448698085386";

// --- نظام حفظ البيانات في ملف محلي ---
const DATA_FILE = './data.json';

function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ blocked_words: [], log_channel_id: null, responses: {} }));
  }
  return JSON.parse(fs.readFileSync(DATA_FILE));
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);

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
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  ].map(cmd => cmd.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
    console.log('✅ Slash Commands Registered!');
  } catch (error) {
    console.error(error);
  }
});

client.on("messageCreate", async (message) => {
  if (message.author.bot || !message.guildId) return;

  const data = loadData();
  const words = data.blocked_words || [];
  const found = words.find(w => message.content.toLowerCase().includes(w.toLowerCase()));

  if (found) {
    try {
      await message.delete();
      if (data.log_channel_id) {
        const logChan = client.channels.cache.get(data.log_channel_id);
        if (logChan) {
          const logEmbed = new EmbedBuilder()
            .setTitle("🚫 كلمة محظورة")
            .setColor(0xFF0000)
            .addFields(
              { name: "بواسطة:", value: `${message.author}`, inline: true },
              { name: "الكلمة:", value: `||${found}||`, inline: true },
              { name: "المحتوى:", value: message.content }
            )
            .setTimestamp();
          logChan.send({ embeds: [logEmbed] });
        }
      }
    } catch (e) { console.log("Delete error"); }
  }
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const data = loadData();

  if (interaction.commandName === "add-word") {
    const word = interaction.options.getString("word").toLowerCase();
    if (!data.blocked_words.includes(word)) {
      data.blocked_words.push(word);
      saveData(data);
      return interaction.reply(`✅ تمت إضافة **${word}** للمنع.`);
    }
    return interaction.reply("الكلمة موجودة مسبقاً.");
  }

  if (interaction.commandName === "set-logs") {
    const channel = interaction.options.getChannel("channel");
    data.log_channel_id = channel.id;
    saveData(data);
    return interaction.reply(`✅ تم ضبط روم اللوق على: ${channel}`);
  }
});

client.login(TOKEN);
          
