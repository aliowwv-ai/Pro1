// ✨ منع كل تحذيرات Deprecation
process.removeAllListeners('warning');
process.on('warning', e => {});

const { 
  Client, 
  GatewayIntentBits, 
  Partials, 
  SlashCommandBuilder, 
  Routes, 
  PermissionFlagsBits, 
  EmbedBuilder, 
  Colors,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');

const { REST } = require('@discordjs/rest');
const fs = require('fs');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => res.send('Bot is alive'));
app.listen(PORT, () => console.log(`🌍 Web server running on port ${PORT}`));

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction]
});

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

let data = {};
if (fs.existsSync("data.json")) {
  data = JSON.parse(fs.readFileSync("data.json"));
}

function saveData() {
  fs.writeFileSync("data.json", JSON.stringify(data, null, 2));
}

function ensureUser(id) {
  if (!data[id]) data[id] = { balance: 0, level: 0, lastReaction: 0, lastDaily: 0 };
}

function checkLevelUp(userId) {
  const user = data[userId];
  const newLevel = Math.floor(user.balance / 100);
  if (newLevel > user.level) user.level = newLevel;
}

// 💎 إعداد الـ Slash Commands للإدارة + /send PRO
client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);

  const commands = [
    new SlashCommandBuilder()
      .setName('resetcoins')
      .setDescription('Reset user coins')
      .addUserOption(o => o.setName('user').setDescription('User').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    new SlashCommandBuilder()
      .setName('addcoins')
      .setDescription('Add coins to user')
      .addUserOption(o => o.setName('user').setDescription('User').setRequired(true))
      .addIntegerOption(o => o.setName('amount').setDescription('Amount').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    // ✨ /send PRO
    new SlashCommandBuilder()
      .setName('send')
      .setDescription('ارسال رسالة احترافية')
      .addChannelOption(option => option.setName('room').setDescription('اختار الروم').setRequired(true))
      .addStringOption(option => option.setName('message').setDescription('اكتب الرسالة').setRequired(true))
      .addStringOption(option => option.setName('type').setDescription('نوع الرسالة').setRequired(true)
        .addChoices({ name: 'عادي', value: 'normal' }, { name: 'Embed', value: 'embed' }))
      .addStringOption(option => option.setName('title').setDescription('عنوان الامبيد'))
      .addStringOption(option => option.setName('color').setDescription('لون الامبيد مثال: Red'))
      .addStringOption(option => option.setName('image').setDescription('رابط صورة'))
      .addStringOption(option => option.setName('buttontext').setDescription('اسم الزر'))
      .addStringOption(option => option.setName('buttonlink').setDescription('رابط الزر'))
  ].map(c => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });

  console.log("Slash commands registered");
});

// 💎 عملة من الريأكشن مع كولداون
client.on("messageReactionAdd", (reaction, user) => {
  if (user.bot) return;
  ensureUser(user.id);

  const now = Date.now();
  if (now - data[user.id].lastReaction < 10000) return;
  data[user.id].lastReaction = now;

  let earned = Math.random() <= 0.05 ? 5 : 1;
  data[user.id].balance += earned;
  checkLevelUp(user.id);
  saveData();
});

// 💬 أوامر البوت النصية القديمة
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  ensureUser(message.author.id);

  if (message.content === "!c") {
    return message.reply(`💎 رصيدك: ${data[message.author.id].balance}\n👑 لفل: ${data[message.author.id].level}`);
  }

  if (message.content === "!top") {
    const sorted = Object.entries(data).sort((a,b) => b[1].balance - a[1].balance).slice(0,10);
    const embed = new EmbedBuilder()
      .setTitle("🏆 Top 10 Users")
      .setColor(Colors.Gold)
      .setDescription(sorted.map((u,i)=> `${i+1}- <@${u[0]}> | 💎 ${u[1].balance} | 👑 ${u[1].level}`).join("\n"));
    return message.reply({ embeds: [embed] });
  }

  if (message.content.startsWith("!t")) {
    const args = message.content.split(" ");
    const member = message.mentions.users.first();
    const amount = parseInt(args[2]);

    if (!member || isNaN(amount) || amount <=0) return message.reply("الاستخدام: !t @user 100");
    ensureUser(member.id);

    if (data[message.author.id].balance < amount) return message.reply("رصيدك لا يكفي ❌");

    data[message.author.id].balance -= amount;
    data[member.id].balance += amount;
    checkLevelUp(member.id);
    saveData();

    return message.reply(`تم التحويل ✅`);
  }

  if (message.content === "!daily") {
    const now = Date.now();
    if (now - data[message.author.id].lastDaily < 86400000)
      return message.reply("💎 يمكنك أخذ الـ daily كل 24 ساعة فقط!");

    data[message.author.id].balance += 10;
    data[message.author.id].lastDaily = now;
    checkLevelUp(message.author.id);
    saveData();

    return message.reply("🎁 تم أخذ 10 💎 اليوم!");
  }

  if (message.content.startsWith("!shop")) {
    return message.reply(
      "🛒 المتجر:\n1️⃣ VIP Role = 500 💎\n2️⃣ إنشاء رتبة شكلية = 100 💎\nاكتب !buy 1 أو !buy 2"
    );
  }

  if (message.content.startsWith("!buy")) {
    const args = message.content.split(" ");
    const choice = args[1];

    if (choice === "1") {
      if (data[message.author.id].balance < 500) return message.reply("ما معك كفاية 💎");
      data[message.author.id].balance -= 500;
      saveData();
      return message.reply("تم شراء VIP 🎉 (ضيف رول يدويًا)");
    }

    if (choice === "2") {
      if (data[message.author.id].balance < 100) return message.reply("ما معك كفاية 💎");
      data[message.author.id].balance -= 100;

      const roleName = args.slice(2).join(" ") || `Role-${message.author.username}`;
      const roleColor = parseInt(args[2], 16) || 0x00FF00;

      try {
        const role = await message.guild.roles.create({
          name: roleName,
          color: roleColor,
          reason: `Created by ${message.author.tag}`
        });
        saveData();
        return message.reply(`✅ تم إنشاء الرتبة: ${role.name}`);
      } catch(e) {
        return message.reply("❌ فشل إنشاء الرتبة، تأكد أن البوت يملك صلاحية Manage Roles");
      }
    }
  }
});

// ⚙️ أوامر الإدارة و /send PRO
client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  // 🔹 أوامر الإدارة
  if (interaction.commandName === "resetcoins") {
    const user = interaction.options.getUser("user");
    ensureUser(user.id);
    data[user.id].balance = 0;
    data[user.id].level = 0;
    saveData();
    return interaction.reply(`تم تصفير ${user.username}`);
  }

  if (interaction.commandName === "addcoins") {
    const user = interaction.options.getUser("user");
    const amount = interaction.options.getInteger("amount");
    ensureUser(user.id);
    data[user.id].balance += amount;
    checkLevelUp(user.id);
    saveData();
    return interaction.reply(`تم إضافة ${amount} 💎`);
  }

  // 🔹 /send PRO
  if (interaction.commandName === "send") {
    const channel = interaction.options.getChannel("room");
    const message = interaction.options.getString("message");
    const type = interaction.options.getString("type");
    const title = interaction.options.getString("title");
    const color = interaction.options.getString("color") || "Blue";
    const image = interaction.options.getString("image");
    const buttonText = interaction.options.getString("buttontext");
    const buttonLink = interaction.options.getString("buttonlink");

    let components = [];
    if (buttonText && buttonLink) {
      const button = new ButtonBuilder()
        .setLabel(buttonText)
        .setStyle(ButtonStyle.Link)
        .setURL(buttonLink);
      const row = new ActionRowBuilder().addComponents(button);
      components.push(row);
    }

    if (type === "embed") {
      const embed = new EmbedBuilder()
        .setDescription(message)
        .setColor(color);
      if (title) embed.setTitle(title);
      if (image) embed.setImage(image);

      await channel.send({ embeds: [embed], components: components });
    } else {
      await channel.send({ content: message, components: components });
    }

    await interaction.reply({ content: "✅ تم ارسال الرسالة بنجاح", ephemeral: true });
  }
});

client.login(TOKEN);
